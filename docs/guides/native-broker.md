# Broker nativo — histórico da issue 0015 e direção de runtime

> Documento histórico recuperado do commit `d63d22c515ca` em 2026-11-02.
> Os resultados abaixo conservam suas datas e não qualificam o código atual.
> Registro de execução concluída: [Stage-2](../../positronic/docs/plans/closed/2026-10-27-stage-2-remediation-plan.md).
> Build/instalação nativa: [instruções atuais](../../AGENTS.md#native-release-build-and-installation);
> MCP: [contrato atual](../../packages/positronic-mcp-docker/README.md).

> **Direção atual:** a [ADR 0057](../../positronic/docs/decisions/0057-native-agent-runtime.md)
> define o agente nativo como alvo permanente. A implementação descrita aqui é
> ponto de partida histórico, ainda sujeito a refatoração e qualificação. MCPs
> e Percival continuam em Docker; a IaC do agente será revista posteriormente.

A [ADR 0046](../../positronic/docs/decisions/0046-mcp-execution-ownership.md) registra a ponte
Linux nativa anterior à migração local para Docker em 2026-11-05. Naquela janela, `positronic-docker.service` assumiu a autoridade e
`positronic-broker-native.service` foi preservado desabilitado. Confirme a
implantação efetiva antes de operar: não inicie outro servidor enquanto o
existente estiver usando a mesma HOME. O histórico dessa migração está no
[plano de migração](../../positronic/docs/plans/closed/2026-11-04-native-to-docker-migration-plan.md).

A instalação qualificada em fixture está descrita a seguir. A seção Operação
conserva as referências históricas do broker. Para a transição de OCI,
consulte a evidência do Plano 3 arquivado e siga um plano de corte autorizado.

> **Registro histórico de 2026-11-18:** a janela do Plano 3 atingiu o limite
> de 5 GiB da candidata nativa após attach e retornou preventivamente ao OCI.
> `positronic-docker.service` voltou a ser a autoridade e
> `positronic-broker-native.service` ficou desabilitada naquela janela. A
> orientação da época era aguardar a remediação de memória antes de novo
> corte. Veja o [registro da etapa 6](../../positronic/docs/plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md).
> Em 2026-11-25, uma release nativa posterior foi instalada e observada
> conforme o [Plano 13](../../positronic/docs/plans/closed/13-POSITRONIC_ISSUES_0029_0048_REGISTRY_AND_PASTE_PLAN.md#registro-de-execução).
> Inspecione a implantação atual antes de operar.

## Instalação qualificada na etapa 2

Use um release produzido pelo build nativo em checkout limpo. Forneça
`--release` e `--home` e prepare o HOME do Positronic com modo 0700, sob
o UID que executará o serviço. O instalador verifica a unit parada, a
autoridade do HOME e a porta de loopback antes de publicar o deployment.
Em instalação nova, a porta padrão é 4096 e a base de projetos é o HOME
da conta. `--port`, `--projects` e `--opencode-config` selecionam valores
explícitos. O seed preenche o HOME vazio e preserva arquivos que já existem.

O perfil padrão exige Docker e conserva o contexto e a identidade do
Engine de uma instalação nativa anterior. Use `--profile standalone`
para um HOME sem Docker MCP ou seus registros. `--start` solicita start
com health da candidata e conserva a política de boot. `--enable` também
habilita a unit. `--linger` habilita o boot sem login explicitamente.

Para upgrade de um deployment legado, confirme primeiro o arquivo SQLite
em uso. Passe `--upgrade --database /caminho/absoluto/do/banco.db` e
selecione o arquivo de configuração existente. Instalações nativas que
já registram `database` em `native.json` reutilizam o caminho registrado
e recusam a seleção de outro banco. O instalador preserva a credencial e
o opt-in de Journal já registrados. A opção `--journal-okf` serve para
preservar esse opt-in quando ele veio de uma configuração anterior
externa ao instalador. Para atualizar conteúdo de uma skill instalada,
use preview/diff, hash esperado e backup pelo fluxo de skills.

O instalador guarda a referência ativa em `~/.config/positronic/native.json`
e mantém os pacotes anteriores em `~/.local/share/positronic/native/`.
O diretório de backup informado contém `deployment.json`, a cópia SQLite
quando há upgrade e os arquivos anteriores do deployment. Cada posição
em `paths`, começando em zero, corresponde ao arquivo de mesmo número no
backup. Uma posição sem arquivo indica que o destino ainda não existia.
Drop-ins locais ficam preservados, com cópia no backup quando presentes.

Em falha de reload ou de start solicitado, o instalador restaura o
conjunto anterior. Se a recuperação também falhar ou o processo for
interrompido sem concluir a transação, `.install-pending` aponta para o
backup e bloqueia outra instalação. Durante a recuperação manual, pare
a candidata e confirme que o HOME está sem autoridade. Compare launcher,
CLI, unit, referências de configuração, banco, drop-ins, enable e linger
com o backup. Restaure o banco somente após conferir que o backup
corresponde ao deployment e que a candidata já soltou o SQLite, incluindo
WAL e SHM. Rode `daemon-reload` e confirme a versão, o banco e a política
esperados antes de retirar o marcador. A cópia da etapa 2 cobre o SQLite
e os artefatos do instalador. O backup coordenado do HOME para o corte
continua previsto na etapa 6.
[Resultados da etapa 2](../../positronic/docs/plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md#2-produzir-o-release-e-tornar-a-instalação-recuperável)

## Operação

Na reversão de 2026-11-18, o launcher voltou a usar `positronic-docker.service`
e o executor permaneceu em `positronic-docker-executor.service`. O Plano 3
registra quais artefatos foram usados e as lacunas de recuperação. Para um novo
corte ou retorno, use o plano autorizado e confirme que o serviço, o backup e
os artefatos disponíveis correspondem à instalação efetiva.

Os comandos abaixo se aplicam a um serviço nativo confirmado. Antes de
iniciar ou reiniciar, confirme a autoridade do HOME e siga o
[procedimento nativo](../../AGENTS.md#native-release-build-and-installation).

```bash
systemctl --user status positronic-broker-native.service
systemctl --user start positronic-broker-native.service
systemctl --user restart positronic-broker-native.service
systemctl --user stop positronic-broker-native.service
journalctl --user -u positronic-broker-native.service --since today
loginctl show-user "$USER" -p Linger
```

O comando cotidiano `positronic` abre a TUI por `attach` a
`https://127.0.0.1:4096` por padrão, passando `--dir` com o campo `home`
de `native.json`. Na instalação observada, o HOME era `/home/bill/.positronic`,
independentemente do cwd do shell ou do serviço. `projects` define a base de
projetos, não o diretório do attach. `positronic /caminho/do/projeto` conecta
com esse diretório; caminhos relativos existentes são resolvidos no shell
chamador antes de mudar o cwd. Flags interativas como `--session` e
`--mini` também usam esse attach quando chamadas sem caminho. A ação privada `attach` também aceita
`--dir=<../diretório>`; opção vazia, repetida, negada ou diretório local inválido
falha no preflight. `positronic attach <../url> --dir <../destino>` usa o CLI upstream
e conserva suporte a diretórios remotos.

Fechar a TUI conserva o serviço e a instância compartilhada. Outros comandos CLI continuam
disponíveis; `positronic-server-cli` é o adapter fixado usado pelas skills.
Não há comando `serve status`: status pertence ao supervisor.

## Contextos temporários e attach de teste

Smokes usam HOME própria e diretório exclusivo. Depois de encerrar/aguardar
todos os clientes desse diretório, o driver solicita
`POST /instance/dispose?directory=<../diretório-absoluto-codificado>` com Basic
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
  --bun /caminho/absoluto/do/bun --docker-context default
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

O health verifica TLS com o certificado local fixado, autenticação, versão
e correspondência entre o listener, o executável e o PID registrado no
`serve.lock`. Recusa, timeout, falha TLS, autenticação, divergência de versão
e configuração inválida retornam erro sem iniciar ou reiniciar uma unit.

`native.json`, `server-password` e os PEMs nativos são privados, modo 0600.
O instalador preserva os PEMs no upgrade. A senha Basic auth protege o
servidor. O launcher fornece à TUI a chave de assinatura de placement, e
o serviço recebe o certificado TLS, sua chave e a chave pública de
placement. A separação da entrega é por processo. Ambos executam sob o
mesmo UID, que pode ler os arquivos privados da própria conta. Consultas
com apenas Basic auth não podem mudar o placement. O token
`mcp/operator.token` autoriza gestão MCP separadamente. A TUI local lê esse token pelo fluxo existente. Nenhuma credencial
concede `LocalOperator` do Harness. Não publicar senha ou token em logs/URL.

Start verifica hash, UID/modos, Engine/contexto fixados e porta disponível.
O core adquire `runtime/serve.lock` pelo FileLock compartilhado, inclusive
quando outra instância tenta usar uma porta diferente. Registros MCP de donos
mortos são conciliados antes do listen; situação ambígua impede readiness.
O wrapper não semeia política/config nem habilita capabilities. Journal OKF
no host atual conserva o opt-in que já existia no launcher anterior.

`Restart=on-failure` cobre saída/crash do processo. O probe de start comprova
readiness autenticado. A unit espera cinco segundos entre tentativas e
limita a cinco partidas em 120 segundos. Conflitos de configuração ou
identidade retornam 78 e impedem restart automático. Engine temporariamente
indisponível retorna 75 após o preflight limitado. Um processo travado
ainda vivo exige diagnóstico e restart operacional; health não é watchdog. O prazo de stop é 60 segundos,
com encerramento do CLI e cleanup dirigido de cada execução. ExecStopPost
reconcilia ownership após saída, inclusive SIGKILL, no perfil Docker.
O cgroup do servidor inclui seus subprocessos e usa `MemoryMax=5G` e
`MemorySwapMax=0`. O cliente e os containers MCP têm medição própria.
[Resultados da etapa 3](../../positronic/docs/plans/closed/03-POSITRONIC_NATIVE_RUNTIME_REFACTOR_PLAN.md#3-consolidar-servidor-supervisão-e-launcher)

## Diagnóstico de cleanup

```bash
positronic-server-cli mcp server recover-runs
```

Os registros privados estão em `$POSITRONIC_HOME/mcp/executions/<../UUID>/`.
Eles contêm Engine, CID e identidade Linux do dono, sem env/perfis. Donos
vivos e ambíguos são preservados. `cleanup-pending` exige conferir Engine e
ownership; não apagar o registro para esconder uma falha. Um create sem CID
confirmado deixa tombstone conservador, pois a requisição pode chegar tarde
ao daemon. Não há coleta por imagem/prefixo Percival nem `docker prune`.

## Build e instalação explícita

Use a versão Bun fixada pelo script de build nativo, uma saída única fora do
checkout e a configuração efetiva da implantação identificada. O procedimento
de build, instalação e verificação está nas [instruções nativas](../../AGENTS.md#native-release-build-and-installation).
Não habilite `--enable` ou `--linger` como parte de uma atualização rotineira;
essas flags alteram a política de inicialização. A refatoração e a migração de
um deployment Docker exigem plano e qualificação próprios.

`--journal-okf` só preserva um opt-in previamente autorizado. A ferramenta
recusa HOME com dono vivo, registra backup privado dos domínios afetados e
usa backup SQLite com `integrity_check`, incluindo WAL pelo protocolo SQLite.
Caches/browser/downloads temporários não integram esse backup de rollout;
o backup integral/G2 tem aceite separado. O artefato fica em
`~/.local/share/positronic/native/<../hash>/`; nenhum checkout mutável é executado.
A configuração efetiva continua no path explicitamente escolhido.

## Rollback e aceites históricos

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
W.b/F3.0.1. Resultados estão no [relatório](../../positronic/docs/reports/POSITRONIC_ISSUE_0015_2026-10-20.md).

## Compose de referência e transição

[`core.compose.yml`](../../positronic/compose/core.compose.yml) é a referência OCI F4.F3:
imagem local fixada/digest, `pull_policy: never`, bind somente loopback,
senha por secret, raiz read-only, UID 10001 e HOME nova provisionada.
Definir `POSITRONIC_IMAGE`, `POSITRONIC_OCI_HOME` e
`POSITRONIC_OCI_PASSWORD_FILE`; `POSITRONIC_HOST_PORT` default é 4096.
`docker compose ... stop agent` preserva os dados. Não usar `down -v`.

A fixture OCI histórica usa outro endpoint/HOME. Nunca iniciar um segundo
escritor da mesma HOME. A referência F4 não recebia Docker CLI/socket; a
implantação Docker posterior adotou acesso direto sob a ADR 0055 e manteve a
ponte host para contratos tipados. Essa qualificação local não conclui os gates gerais de
release/distribuição F5.0 nem App Store/Native MCP Manager F6.0. Para a
implantação Docker existente, consulte as [instruções operacionais](../../AGENTS.md#existing-oci-deployments-and-docker-mcp-operations)
e o [runbook P6](./POSITRONIC_P6_RECOVERY_RUNBOOK.md), quando aplicável.
