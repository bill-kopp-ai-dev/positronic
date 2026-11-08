# Plano de correção da issue 0015 — Boot do broker e lifecycle dos containers MCP

> **Acompanhamento substituído em 2026-10-25:** este plano já arquivado preserva
> implementação, desenho e evidências de 20/10, inclusive a numeração de fases
> usada à época. Boot nativo com MCP e reconciliação/complemento humano W.b
> passam ao [plano consolidado](./POSITRONIC_NATIVE_MCP_ACCEPTANCE_PLAN.md).
> A [issue 0015](../../issues/closed/0015-positronic-broker-not-started-on-boot-and-mcp-fixture-leaks.md)
> foi encerrada em 2026-11-08 após a substituição do aceite nativo pela
> operação Docker; os checklists abaixo são históricos.

- **Status:** implementado e implantado como ponte nativa; stop/start, crash/recovery e attach aprovados no host. Reboot real e gate humano W.b pendentes. Ver [relatório de execução](../../reports/POSITRONIC_ISSUE_0015_2026-10-20.md).
- **Data:** 2026-10-20.
- **Issue:** [0015 — broker ausente no boot e containers Percival avulsos](../../issues/closed/0015-positronic-broker-not-started-on-boot-and-mcp-fixture-leaks.md).
- **Base investigada:** `8d2955ff15a94fbca1a50c6783e685c98c4e4072`, branch de produto `main`, checkout inicialmente limpo.
- **Fases:** correção de lifecycle/fixtures em F3; boot/distribuição em F4.F3; transporte MCP do core OCI continua em F5.
- **Autorização:** investigação inicial limitada ao plano; em seguida o operador pediu executar o plano. ADR 0046 aceita, instalação opt-in autorizada nesta sessão. Reboot real requer janela coordenada por afetar outros produtos. Nenhuma migração de HOME foi autorizada ou executada.

## Registro de execução (2026-10-20)

I15.0–I15.3 implementadas, com repro real de SIGKILL do CLI, 11 cenários
adversariais, regressão de broker compilado e cinco runs F3.0.1 sem sobras.
O smoke Percival real passou 4/4, com três chamadas e duas transições por
servidor. I15.4 entregue como ponte nativa systemd, binário fixado por hash,
backup SQLite validado, senha privada e linger. I15.5 tem Compose de
referência validado em HOME nova; o installer/release F4 e executor F5
mantêm seus gates. I15.6 não encontrou os avulsos históricos; preservou os
oito containers existentes e instalou a ponte na HOME/UID atuais.

Durante o ensaio foram corrigidos: espera pela remoção assíncrona no
Engine, aquisição do FileLock após recuperação e falso conflito de porta
por TIME_WAIT no preflight. Os registros agora incluem hashes de contexto
e instalação para distinguir conexões legítimas da mesma imagem.

Reboot real e percurso humano W.b continuam pendentes. Os requisitos e
checklists abaixo preservam o desenho aprovado; resultados efetivos e
limitações estão no relatório, sem fechar gates por inferência.

## 1. Resultado esperado e recomendação

Entregar um caminho explícito para o operador ter `opencode serve` disponível após o boot e um lifecycle MCP que encerre e confira os containers que criou. O servidor continua sendo a autoridade; o broker MCP é uma capability desse processo, sem daemon adicional.

Recomendação em três entregas:

1. **Corrigir primeiro o lifecycle MCP no host**, incluindo descoberta HTTP/CLI, conexões persistentes e fixtures. Cada execução deve ter identidade própria e encerramento verificável. `client.close()` e `--rm` sozinhos não constituem esse aceite.
2. **Propor uma exceção operacional temporária para o host atual:** `systemd --user` supervisiona diretamente um artefato nativo fixado de `opencode serve`, sob o UID/HOME do operador, com Docker CLI/Engine locais. Essa ponte atende ao requisito de broker MCP utilizável antes de F5. Precisa de ADR e alinhamento explícito com F3/F4, pois diverge da supervisão canônica por Compose já escolhida nos planos ativos.
3. **Entregar o Compose canônico em F4.F3**, reutilizando a imagem OCI e seu probe autenticado, inicialmente com as limitações declaradas de MCP e Memory. A migração da ponte para OCI somente ocorre quando os gates do executor F5 e da HOME estiverem satisfeitos.

Apenas adicionar Compose à imagem atual resolve a disponibilidade do core, mas deixa a invocação MCP indisponível: a imagem não contém Docker CLI e não recebe socket/API do Engine. Por isso o aceite de boot do core e o aceite do broker devem ter resultados distintos. Se a exceção nativa for recusada, a alternativa coerente é antecipar formalmente o executor F5 e seu ADR; o bloqueio MCP permanece aberto até essa entrega.

## 2. Evidências e correções necessárias no diagnóstico

### 2.1 Fontes e observações novas

Inspeção do host em **2026-10-20, aproximadamente 11:48 UTC**, sem iniciar processos do produto, chamar tools MCP ou modificar estado:

| Evidência | Resultado | Limite da conclusão |
|---|---|---|
| `docker ps -a` e projeção restrita de `docker inspect` | Oito containers: gateway nanobot, broker Percival e seis `percival-mcp-*`; nenhum Positronic e nenhum dos nomes aleatórios relacionados na issue | Os avulsos históricos não podem ser inspecionados nesta amostra; não se conhece quem os encerrou/removeu |
| `ss -ltn` fora do sandbox, após bloqueio de netlink | Sem listeners em 4096, 12790 ou 5050; nanobot em 18790/8765, além de outros listeners não atribuídos | A porta isoladamente não identifica autoridade; futuras verificações devem conferir também processo, HOME e deployment |
| Inspeção de processos Bun/OpenCode/Positronic por executável e argumentos selecionados | Nenhum processo correspondente visível na consulta | Não comprova o estado histórico imediatamente após cada tentativa de inicialização |
| Registry do operador, projeção sem perfis/credenciais | Schema v2; seis instalações globais ativadas: AgentMail r14, Khan r8, Deep Research r14, Notes r17, Weather r2 e OSM r2; fontes locais por image ID | Validade completa de perfis, mounts, allowlists e transições exige auditoria adicional; schema e IDs não provam ausência de corrupção |
| HOME existente | `/home/bill/.positronic` pertence ao UID 1000; sem os dois paths `JOURNAL.md` recusados pelo launcher OCI, nem os três nomes alternativos de config verificados | Ausência desses arquivos não substitui G2/preflight nem homologa adoção da HOME pela imagem |
| Containers nanobot gateway e broker | Labels Compose do projeto `nanobot`, `restart: unless-stopped` | Confirma o mecanismo de restart desses dois containers |
| Seis containers fixos `percival-mcp-*` | Criados em 10/10, reiniciados em 20/10; sem labels Compose, `restart: no`, `OpenStdin: true`, `AutoRemove: false` | A afirmação de que os seis são serviços Compose com restart é incorreta nesta amostra. Seu mecanismo de inicialização precisa ser rastreado separadamente |
| Histórico Git de caminhos de Compose/units e arquivos rastreados correspondentes | Nenhum serviço Positronic encontrado nos caminhos pesquisados | Não exclui unit externa ao repositório ou configuração antiga não versionada |

A coleta usou campos selecionados; não foram publicados `Config.Env`, argv completos, conteúdo de perfis, tokens, mounts privados ou payloads de tools.

### 2.2 Afirmações da issue que não podem orientar a implementação

| Afirmação original | Correção para este plano |
|---|---|
| Treze containers, sete avulsos, mas a tabela lista dois avulsos para cada uma de seis imagens | A tabela implica doze avulsos. Não adotar nenhum desses totais como baseline; reconciliar por container ID completo, timestamps e evento de criação |
| `8000/tcp` ou `8080/tcp` prova HTTP paralelo e disputa de portas | `Ports` com valor `null` indica ausência de publicação ao host. `EXPOSE` não comprova listener HTTP, protocolo ativo ou conflito de bind |
| Containers extras usando as mesmas imagens violam o inventário v2 | Image ID identifica a imagem, não uma instância de processo. Uma conexão stdio pode criar um container; descoberta e clientes simultâneos podem legitimamente criar instâncias distintas |
| Todos precisam existir sob `localhost:5000/percival/...` | A execução atual aceita `local-image` por `sha256` completo. A tag auxilia procedência; registry privado ativo não é pré-requisito para executar imagem local já presente |
| Proibir `docker run` e mover dependências para Compose resolve o vazamento | `ManagedServers.command()` usa deliberadamente `docker run --pull=never --rm --init --interactive`. É o mecanismo vigente do broker stdio. O defeito a investigar é perda de ownership/encerramento, não o comando em si |
| Instalar OCI montando diretamente a HOME do operador | A imagem usa UID/GID 10001:10001, mas a HOME atual é UID 1000 e contém paths canônicos do host. Um bind simples não satisfaz ownership, seed, identidade de projetos ou compatibilidade de storage |
| `POSITRONIC_HOME=/home/positronic` é equivalente ao default OCI | O default é `/home/positronic/.positronic`; `/home/positronic` é o `HOME`. O nome da variável é sensível a maiúsculas/minúsculas |
| `positronic serve status` é comando existente de verificação | O CLI atual oferece `serve`, não esse subcomando. Usar o supervisor escolhido, probe autenticado e identificação do processo |
| Health HTTP 200 demonstra broker MCP funcional | O probe atual só valida saúde/versão HTTP; o aceite MCP exige `initialize`, `tools/list` e chamada permitida no runtime alvo |

Na implementação, atualizar a issue por adendo datado, preservando os relatos históricos e distinguindo observação, inferência e refutação. Não reescrever o passado como se os avulsos ainda estivessem presentes.

## 3. Diagnóstico no código

### 3.1 Boot: lacuna confirmada, não regressão comprovada

- [`positronic-dev.sh`](../../scripts/positronic-dev.sh) prepara HOME/XDG/config e termina com `exec bun ... src/index.ts`. Não instala serviço nem habilita restart; a execução em foreground é comportamento esperado.
- [`Dockerfile`](../../Dockerfile) entrega `ENTRYPOINT positronic`, `CMD server` e `HEALTHCHECK`. Produzir/carregar uma imagem não cria um container persistente.
- [`entrypoint.ts`](../../runtime/entrypoint.ts) configura secrets, seed e execução do core; não cria integração de boot. O [relatório F3.A](../reports/POSITRONIC_F3_DOCKER_2026-10-19.md) exclui Compose/boot e MCP dentro do core.
- [F4.F3](./POSITRONIC_F4_EXECUTION_PLAN.md#f4f3--boot-integration-modo-serviço) já determina Compose/Docker daemon; a unit opcional envolve Compose, sem supervisionar diretamente o core. A recomendação nativa deste plano é uma exceção nova e temporária, não uma decisão já vigente.

**Conclusão:** existe uma lacuna de deployment conhecida pelos planos. Não há evidência suficiente para afirmar remoção acidental de um serviço anterior.

### 3.2 MCP: cleanup do processo cliente não verifica cleanup no Engine

[`ManagedServers.command()`](../../../packages/positronic-mcp-docker/src/managed.ts) gera o `docker run` fixado por imagem, com `--rm`, mas sem CID file, labels de ownership, nome exclusivo ou handle do container. Preserva o entrypoint da imagem; não introduz HTTP nem publica portas.

O [`StdioClientTransport` instalado](../../../packages/opencode/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js) fecha stdin, espera até dois segundos, envia SIGTERM ao processo filho e, depois de outra espera, SIGKILL. Esse filho pode ser o **cliente Docker**. Não existe ali verificação no Engine de que o container encerrou. A existência desse caminho é comprovada; sua participação nos avulsos históricos ainda é hipótese.

Pontos de integração relevantes:

| Caminho | Comportamento atual | Trabalho requerido |
|---|---|---|
| [`src/mcp/index.ts`](../../../packages/opencode/src/mcp/index.ts), `connectTransport`, `create`, `closeClient`, `storeClient` e finalizer | Já fecha transports em falha de connect, falha de listagem, substituição e descarte. O finalizer também procura descendentes do PID local | Preservar essas proteções e adicionar lifecycle do container. Containers do daemon não são garantidamente descendentes do CLI |
| Mesmo arquivo, `refreshManaged` | Compara JSON de comando + `refreshKey` e refaz conexão quando necessário | Manter descrição desejada estável; criar UUID/CID/labels somente na aquisição da execução. Aleatoriedade em `activeConfigs()` causaria reconexões contínuas |
| [`mcp-discovery.ts`](../../../packages/opencode/src/server/routes/instance/httpapi/mcp-discovery.ts) | `finally` fecha client, mas não confere o container; connect/list sem deadline global explícita própria | Aplicar handle compartilhado, deadline e cleanup verificável também nas falhas |
| [`positronic-mcp-docker.ts`](../../../packages/opencode/src/cli/cmd/positronic-mcp-docker.ts), `discover` | Cria transport e fecha client em `finally` | Usar o mesmo contrato de aquisição/liberação da descoberta HTTP |
| [`percival-v2.ts`](../../../tests/integration/mcp-local-image-smoke/percival-v2.ts) | Mantém servidor Positronic descartável e cliente MCP direto; consultar `/mcp` abre conexões adicionais. Encerra servidor, mas não verifica containers | Distinguir instâncias legítimas e sobras, registrar execução e limpar todos os recursos próprios |
| [`run-f3-0-1.ts`](../../../tests/integration/mcp-local-image-smoke/run-f3-0-1.ts) | Fixture sintética com uma imagem própria; fecha client, mas o delete da instalação só ocorre no caminho feliz | Separar cleanup de registro, processo e container; emitir resultado parcial e falha quando algum cleanup não conclui |

Weather e OSM não fazem parte dos quatro servidores da fixture F3.0.1, mas estão ativados no registry real. Sua presença na duplicação histórica sugere investigação da inicialização do inventário real, e não atribuição automática ao driver de quatro servidores.

## 4. Contratos da solução

### 4.1 Autoridade, configuração e transporte

- Um runtime operacional escritor por HOME. Nenhum start/attach/atalho deve iniciar silenciosamente uma segunda autoridade. Fixtures usam HOMEs independentes.
- A autoridade permanece `opencode serve`. A conexão MCP pertence ao contexto/instância que a abriu; não impor um singleton global por imagem ou servidor que quebre isolamento entre projetos.
- Continuar `transport: stdio`, imagem local imutável, `--pull=never`, gates de ativação/escopo/mounts/allowlist e autorização por chamada. Não anexar a containers nanobot preexistentes para contornar esses gates.
- A disponibilidade HTTP não habilita Heartbeat, Dream, schedules, recall ou novas instalações MCP. Reinício não reinjeta inputs nem repete efeitos externos ambíguos.
- Preservar os schemas de inventário/perfis v2. Eventual formato privado de ownership operacional será definido em ADR, sem promover registros v1 ou criar uma migração de HOME.

### 4.2 Propriedade e encerramento de cada execução MCP

Proposta de handle por execução com `runId`, container ID completo quando disponível, identidade da instalação e do dono, estado e operação de fechamento idempotente:

1. Criar diretório privado por execução, UUID imprevisível, arquivo de ownership publicado atomicamente e destino exclusivo para `--cidfile`. CID file começa ausente, conforme o contrato do Docker CLI.
2. Associar labels como `io.positronic.managed=mcp`, `io.positronic.run=<uuid>` e identidade opaca da HOME/dono. Não incluir credenciais, conteúdo de perfil ou paths privados em labels. O nome exclusivo pode auxiliar recuperação antes de o CID file aparecer.
3. Definir ownership antes de iniciar o processo. Se houver persistência para recuperação, registrar boot ID, PID e início do processo, além de nonce; PID isolado não identifica um dono vivo com segurança.
4. No encerramento, impedir novas operações, fechar o transporte, aguardar por prazo definido e verificar CID/labels no Engine. Se o container próprio continuar vivo, executar stop com timeout e remoção dirigida ao ID verificado; desaparecimento por `--rm` é sucesso idempotente.
5. Cobrir a corrida de cancelamento antes do CID file, criação tardia, disconnect simultâneo com refresh, Engine indisponível e morte do CLI. Não devolver sucesso de cleanup enquanto um container identificado permanecer vivo.
6. Orçamento proposto de encerramento: até 15 s por conexão, com stop limitado e escalonamento dirigido. O limite final deve ser medido na fixture e ficar abaixo do `TimeoutStopSec` do serviço.
7. Se o Engine estiver inacessível, preservar metadados privados e registrar `cleanup-pending`, com exit/status de falha. Não apagar a única evidência de ownership para produzir resultado verde.
8. SIGKILL do broker não permite executar finalizers. No próximo start/doctor, reconciliar apenas execuções com ownership comprovado de dono morto. Dono vivo é preservado; situação ambígua exige diagnóstico e remediação explícita. Não inferir abandono só por idade ou nome aleatório.

O helper de gestão Docker deve ficar na capability `@positronic/mcp-docker`, com integração SDK/Effect na camada de aplicação adequada, sem importar internals da aplicação de volta para a capability. Definir a API após o repro; não adicionar dependência MCP SDK à capability apenas para compartilhar `finally`.

Manter uma identidade Effect e o lock único. Nenhum dado de execução aleatório entra na comparação de configurações desejadas ou nos fingerprints CAS de transições.

## 5. Execução por etapas

### I15.0 — Consolidar baseline e decisões

**Entregas:** adendo à issue, relatório de investigação e ADR(s) das mudanças propostas.

- Registrar SHA das fontes, Bun 1.3.14, contexto/socket do Docker, versões, container IDs completos, timestamps e campos seguros de ownership/restart. Guardar evidências privadas com modos 0700/0600 e publicar somente projeções sem segredos.
- Auditar registry/perfis v2 por leitura: imagem presente, revisão, configuração correspondente, configuração global/local, allowedProjects, mounts existentes e transições pendentes. Hashes e nomes de variáveis podem entrar no relatório; valores de `env`, tokens e dados montados não entram.
- Rastrear o responsável pelos seis containers fixos e o bootstrap nanobot sem alterar esse produto. Não classificá-los como órfãos por falta de label Compose.
- Localizar o launcher local e verificar se delega ao script versionado; registrar o que realmente foi executado na inicialização manual, quando houver histórico/evidência disponível. A HOME e o entrypoint usados são fatos a coletar, não inferências por ausência de container.
- ADR de lifecycle: ownership, recuperação após crash, retenção de metadados pendentes, concorrência e remoção dirigida.
- ADR da ponte nativa: caráter excepcional a F4.F3, UID/HOME atuais, artefato fixado, opt-in de boot, exclusão de dois escritores e condição de retirada. Se não aprovado, registrar a dependência F5 e manter o gate de broker aberto.

**Saída:** fatos e hipóteses reconciliados; decisão sobre ponte versus dependência F5 registrada antes de qualquer instalação. A correção de lifecycle pode avançar independentemente do deploy.

### I15.1 — Reproduzir em isolamento e identificar a causa

**Entregas:** fixture adversarial sem credenciais e relatório por cenário.

Usar HOME/projetos temporários, imagens sintéticas stdio e IDs exclusivos. A fixture não importa nem ativa o registry do operador. Produzir casos reais de processo/container:

1. MCP stdio normal que sai ao EOF.
2. Imagem que não responde a `initialize` e continua viva após EOF.
3. Processo que ignora SIGTERM e exige encerramento dirigido.
4. Falha em `tools/list` depois de connect bem-sucedido; timeout em `tools/call`.
5. Cancelamento durante criação do container e antes da publicação do CID.
6. Substituição por mudança de `refreshKey`, desativação, delete, descarte da instância e SIGTERM do servidor.
7. Dois clientes legítimos da mesma imagem em projetos/instâncias distintos.
8. SIGKILL do broker seguido de restart e reconciliação; indisponibilidade transitória do Engine.

Capturar `create/start/die/destroy` com filtro da execução e consultar o Engine antes/depois. Medir separadamente processo CLI encerrado, container parado, container removido e instalação removida. Processos retornarem status 0 não basta.

**Saída:** pelo menos uma sequência reproduzível identifica o mecanismo do vazamento ou comprova que a hipótese não reproduziu. Uma falha de cleanup sintética demonstra a lacuna, mas não comprova sozinha a origem dos avulsos históricos. Para estes, manter atribuição inconclusiva quando faltarem IDs/eventos.

### I15.2 — Implementar lifecycle compartilhado e recuperação

**Entregas:** handle de execução, finalização idempotente, integração de consumidores e testes de regressão.

- Separar descrição estável do comando de aquisição de recursos efêmeros; preservar `command`/`refreshKey` estáveis quando não houver alteração de configuração.
- Integrar ownership em conexão gerenciada, descoberta HTTP/CLI e fixtures. Aplicar a extensão apenas ao Docker MCP gerenciado; MCP remoto e comandos stdio arbitrários mantêm seus contratos.
- Utilizar aquisição/liberação de recursos do Effect onde o runtime já usa Effect. Bindar serviços a variáveis nomeadas; não introduzir outra instância de Effect ou outra camada por Session ID.
- Cobrir todos os caminhos atuais de fechamento sem retirar proteções existentes: falha de connect/listagem, refresh, substituição, disable/delete, descarte e shutdown.
- Definir serialização da substituição de uma conexão para evitar corridas de close/store; preservar concorrência entre instâncias e projetos independentes.
- Adicionar deadline global para descoberta e propagação de cancelamento. Fechamento deve esperar cleanup ou devolver diagnóstico de falha, incluindo evidência recuperável quando o daemon estiver indisponível.
- Implementar recuperação de execuções próprias após crash conforme ADR. Não executar `docker prune`, remoção por ancestor/image ou coleta global de containers sem dono verificável.
- Registrar apenas IDs, fases, duração e resultado operacional. Nunca serializar comando completo, environment ou stderr potencialmente secreto no audit público.

**Saída:** cenários I15.1 passam no Engine real; execuções alheias permanecem intactas; falha do cleanup é observável e recuperável.

### I15.3 — Corrigir fixtures e roteiro F3.0.1

**Arquivos:** `run.ts`, `run-f3-0-1.ts`, `percival-v2.ts`, fixture adversarial nova, `TEST-GUIDE.md`, runbook W.b e relatório F3.0.1.

- Fazer cleanup também após falha anterior ao delete da instalação; encerrar clientes, servidor e containers antes de remover HOME temporária. Preservar evidências pendentes quando falhar.
- Emitir JSON final/parcial por servidor mesmo em erro, com fases e contagens de recursos próprios. Preservar o erro primário e reportar falhas adicionais de cleanup sem mascará-lo.
- Conferir explicitamente zero containers próprios, inclusive parados, após o prazo de limpeza. Retenção de HOME para investigação não deve manter containers em execução implicitamente.
- Repetir a fixture três vezes e executar duas runs isoladas em paralelo: nenhuma run remove recursos da outra. O smoke Percival pode ter mais de uma conexão legítima durante o ensaio; todas precisam ter dono e encerrar ao final.
- Corrigir a pré-condição de registry privado obrigatório: identificar imagens locais por IDs completos e verificar presença/procedência. Não fazer pull implícito.
- Substituir `serve status` por comandos reais do supervisor e health autenticado. Conferir endpoint, PID/container, HOME e versão do servidor ao qual a TUI está conectada.
- Manter AgentMail e Deep Research com `bridge` quando precisarem de APIs externas, conforme F3.0.1 #1; o runbook atual manda `none` para AgentMail e precisa ser reconciliado com o plano. Fixtures determinísticas continuam `network: none`; Khan preserva o provider atual e workspace sintético.
- Usar TUI por `attach` para o servidor supervisionado. Basic auth e `mcp/operator.token` são credenciais distintas; validar o envio de `x-positronic-operator` pelo fluxo existente, sem colocar token/senha em argv/URL. Loopback não concede autoridade administrativa nem `LocalOperator` do Harness.
- Não fazer novos installs com os mesmos IDs que já existem na HOME do operador. Escolher HOME de ensaio isolada e auditada ou planejar explicitamente backup/delete/reinstall por TUI no alvo autorizado. Instalar por cima não é precondição válida.
- Manter gate humano de revisão da allowlist, Global ↔ Local, chamadas seguras e exclusão tipada. Fixtures não encerram W.b.

**Saída:** relatório da fixture com quatro IDs e cleanup comprovado; runbook executável e coerente com os contratos vigentes. O aceite TUI real continua pendente até o percurso do operador.

### I15.4 — Ponte nativa para disponibilizar o broker no boot

**Dependências:** ADR da exceção, lifecycle corrigido e preflight do alvo. Esta é a recomendação para resolver a operação MCP atual sem aguardar o executor F5.

**Artefatos propostos:** template `positronic/systemd/positronic-broker-native.service`, wrapper `positronic/scripts/positronic-serve-native.sh`, probe autenticado e procedimento de instalação/retirada. São nomes novos propostos, não comandos existentes.

- Preparar artefato nativo das mesmas fontes corrigidas, identificado por commit/hash e versão; preferir o artefato já exercitado pelos smokes nativos, validando dependências no host. Não supervisionar um checkout `main` mutável como instalação final. `positronic-dev.sh serve` serve apenas como referência do ambiente ou ensaio inicial isolado.
- Wrapper valida runtime absoluto/hash, Docker CLI/contexto fixado, HOME absoluta existente, config efetiva, UID/GID e porta. Exporta XDG/TMPDIR canônicos e `EXPERIMENTAL_POSITRONIC=true` antes de carregar o core; usa `exec`, preservando exit codes. Acesso à HOME acontece no UID 1000 atual, sem chown recursivo.
- Reutilizar o contrato de secrets do runtime por arquivo privado e entregar `OPENCODE_SERVER_PASSWORD` ao core. Não presumir que o CLI nativo lê `*_FILE` sozinho. Preservar a config atual, sem trocar silenciosamente `OPENCODE_CONFIG` ou semear defaults por cima dela.
- Unit `Type=simple`, `Restart=on-failure`, `RestartSec=5`, limites de tentativas, `TimeoutStopSec` maior que cleanup e `KillMode=control-group`. Docker daemon possui cgroups próprios; o lifecycle do item I15.2 continua indispensável.
- Fixar `--hostname 127.0.0.1 --port 4096` no nativo, após verificar disponibilidade; não usar `POSITRONIC_OPENCODE_PORT`, que não tem leitor. `WorkingDirectory` deve ser o HOME/global do operador, não o checkout como projeto implícito.
- `systemd --user` não deve depender de `docker.service` do manager do sistema como se fosse unit do mesmo manager. Tratar readiness do Engine no preflight com prazo e retry limitado; documentar o contexto/socket e permissões do grupo Docker.
- Habilitar boot sem login por linger somente na instalação explicitamente aprovada. Não usar Hyprland para iniciar o serviço; a disponibilidade deve independer da sessão gráfica.
- Adicionar health de readiness no procedimento de start/status. Systemd reinicia saída do processo; servidor travado, porém vivo, exige diagnóstico/ação operacional, não promessa implícita de restart automático por health.
- Antes de start, recusar outra autoridade sobre a mesma HOME; porta ocupada deve falhar com diagnóstico. Definir exclusão mútua de startup e a forma de conferir runtime já ativo; um teste só de porta não protege HOMEs compartilhadas em portas distintas.
- Launcher de uso cotidiano conecta à autoridade existente por `attach`; ausência do servidor produz instrução de start/status, sem criar outra autoridade. Validar que fechar TUI não encerra o serviço.

**Saída:** start/stop/restart, crash e boot sem login exercitados; broker MCP utiliza Docker no host; HOME/projetos/perfis preservados. Documentar a exceção como temporária, sem marcar F4/F5 inteiras como concluídas.

### I15.5 — Compose canônico para o core OCI

**Dependências:** F4.F3 e contratos F4.F4 aplicáveis. Pode ser preparado em fixture separada da ponte.

**Artefato proposto:** `positronic/compose/core.compose.yml` de referência, consumível pela futura IaC; evitar dois Compose concorrentes e divergentes no monorepo.

- Serviço `agent`, imagem candidata fixada pelo image ID local verificável; publicação futura usa digest OCI de registry. `pull_policy: never` para a candidata local, `restart: unless-stopped`, `init: true`, command `server` e projeto Compose fixo.
- Publicar apenas `127.0.0.1:4096:4096`, respeitando `POSITRONIC_SERVER_PORT=4096`. Reusar o HEALTHCHECK existente e secret `server_password` somente leitura. Não copiar `curl` anônimo como health de um servidor autenticado.
- HOME nova explicitamente provisionada em fixture, dono 10001:10001 e modo 0700; FS raiz somente leitura e `cap_drop: ALL`, conforme o smoke já homologado. Secrets precisam ser legíveis pelo UID efetivo; validar comportamento real de bind de secrets.
- Nenhum socket Docker, Docker host remoto ou instalação improvisada de Docker CLI no core. O status operacional precisa mostrar que MCP gerenciado aguarda executor F5, sem mascarar a limitação como ready.
- Não montar a HOME UID 1000 do operador para teste rápido. Adoção futura exige preflight/G2, backup/restore, compatibilidade de ownership, paths absolutos de projetos/mounts e validação de identidade. Memory/Docker com volume mantém seu gate separado.
- Repetir `compose up -d agent` não cria outra autoridade. Não fixar `container_name` como substituto de ownership; projeto/serviço Compose identificam o deployment.
- Parar com `compose stop agent`; remover o container sem apagar dados quando necessário. Nunca usar `down -v` como rollback. Uma unit opcional `oneshot` pode envolver Compose conforme F4.F3, sem `Restart=always` ao redor de `up -d`.
- Validar restart do processo e boot do daemon/host. `unless-stopped` preserva parada administrativa intencional; health `unhealthy` por si só não deve ser apresentado como garantia de restart.

**Saída:** core OCI disponível após boot na fixture, com health e persistência básicos; resultado MCP marcado indisponível até executor F5. Isso não substitui o aceite broker da ponte.

### I15.6 — Remediação dos avulsos e rollout supervisionado

- Capturar novo baseline por ID completo; os nomes da issue são apenas pistas históricas. Na amostra desta investigação nenhum avulso permanecia presente: registrar esse fato, sem inventar remoção de sete ou doze containers.
- Gerar manifesto concreto de candidatos, com ID, imagem, criação, dono comprovado, estado e motivo. Ausência de owner verificável não autoriza remoção automática de containers antigos.
- Preservar os oito containers observados e recursos nanobot. Nenhum filtro amplo por imagem, prefixo `percival`, ancestor ou ausência de label pode servir de lista de remoção.
- Para candidatos aprovados, stop por ID com timeout, inspecionar dados graváveis necessários à preservação e remover somente containers; não remover imagens, volumes, vaults, credenciais ou registros MCP por consequência.
- Se não houver candidatos, registrar remediação `não aplicável à amostra atual; origem/encerramento históricos não determinados`, mantendo a evidência de prevenção por reprodução e regressão.
- Antes do rollout, registrar runtime/versão anterior, configuração do serviço e backup validado dos domínios afetados. Interromper escritores durante snapshots consistentes; cópia de SQLite ativo sem protocolo de backup não é evidência suficiente.
- Instalar a ponte ou ativar o caminho aprovado, conferir saúde e conectividade MCP, executar restart controlado e, em janela combinada, reboot real. Alterações de boot/reboot e cleanup de recursos reais dependem de autorização operacional específica.
- Atualizar issue, relatórios e planos com resultados reais. A ausência original de boot é evidência baseline; o aceite final deve demonstrar a presença após boot, corrigindo o primeiro checkbox da issue.

**Saída:** operação estabilizada, efeito de cada intervenção identificável e nenhum recurso alheio alterado.

## 6. Matriz de verificação e evidências

Os testes abaixo são **planejados**, não foram executados nesta investigação. Rodar testes a partir dos diretórios dos packages, com Bun 1.3.14.

| Área | Cenário | Critério mensurável |
|---|---|---|
| Lifecycle normal | connect/list/call/close e descoberta HTTP/CLI | Zero containers próprios vivos ou parados após deadline; nenhum CLI pendente |
| Falhas de protocolo | initialize/list/call com timeout/erro | Erro primário preservado, cleanup comprovado ou `cleanup-pending` explícito |
| Sinais | EOF, SIGTERM, SIGKILL do CLI e do broker | Shutdown gracioso limpa; morte sem finalizer deixa ownership recuperável e restart reconcilia |
| Corridas | cancelamento pré-CID, criação tardia, refresh com close | Sem criação fora do tracking, sem remover cliente novo ou execução alheia |
| Config estável | repetir status/tools sem alteração | `refreshKey`/comando estáveis, sem reconexões ou containers novos por UUID |
| Config alterada | Global → Local → Global, disable/delete | Conexões antigas terminam, novas respeitam o escopo e gates por chamada |
| Concorrência | Mesma imagem em duas instâncias/projetos; duas fixtures | Fechar A preserva B; containers simultâneos têm donos identificáveis |
| Recuperação | Engine indisponível e retorno; PID reutilizado | Nenhum sucesso falso; dono vivo/ambíguo preservado; pendência conciliável |
| Repetição | Três fixtures consecutivas | Quatro IDs passam por run; contagem final de containers próprios é zero em cada run |
| Boot nativo | Start/restart, crash, reboot sem login | Uma autoridade na HOME; health autenticado válido e chamada MCP segura aprovada |
| TUI | Attach, abrir `/mcp` ou `Ctrl+Shift+M`, fechar/reabrir | Usa o mesmo servidor; administração valida token próprio; serviço continua ativo |
| Boot Compose | `up` repetido, parada manual, reboot | Um serviço `agent`; comportamento de restart documentado; health real |
| Preservação | Antes/depois rollout | Registry/perfis/identidade sem alteração não planejada; nanobot e containers fixos preservados |

Comandos iniciais para a implementação, ampliados apenas para áreas efetivamente alteradas:

```bash
# cwd: packages/positronic-mcp-docker
bun test test/managed.test.ts test/service.test.ts
bun typecheck

# cwd: packages/opencode
bun test test/mcp/lifecycle.test.ts
bun typecheck

# cwd: packages/positronic-mcp-docker — driver de integração fora da raiz
bun ../../tests/integration/mcp-local-image-smoke/run-f3-0-1.ts
```

Acrescentar à suíte os testes do helper novo, descoberta HTTP/CLI e recuperação conforme os arquivos criados. Smoke real Percival e testes de reboot são passos separados, supervisionados. Não executar imagem/perfis reais como parte de regressão automática sem credenciais.

Mudanças em fontes incorporadas exigem ADR na família apropriada e regeneração do catálogo com `positronic-fork.py catalog`, seguida de `verify` e replay isolado. Revisar as famílias efetivamente mapeadas pelo script — capability MCP, integração HTTP e lifecycle não necessariamente pertencem à mesma família. Documentar regressões nos ADRs correspondentes.

Se a implementação alterar Protocol ou Server HttpApi público, executar `bun run generate` em `packages/client`; não editar código gerado. Se alterar apenas ownership interno sem contrato público, não inventar endpoint para essa finalidade. Executar `bun typecheck` nos packages consumidores afetados e checks de arquitetura/documentação pertinentes antes de commit.

**Relatório proposto:** `positronic/docs/reports/POSITRONIC_ISSUE_0015_<data>.md`, com commit, hashes dos artefatos, contexto Docker, UTC, baseline, resultado por cenário, recursos criados/removidos/preservados e limitações. Anexos com segredos ficam privados; registrar hashes/projeções seguras. Não somar contagens de runs como se fossem um único ensaio.

## 7. Rollback e condições de parada

- **Código:** reverter o commit da mudança problemática e reconstruir artefato identificado; preservar catálogo/ADR coerentes com as fontes revertidas. A reversão deve manter a capacidade de localizar execuções já criadas com o formato novo.
- **Ponte nativa:** parar/desabilitar a unit, aguardar cleanup, conferir containers próprios e restaurar referência ao artefato anterior. Remover linger somente se tiver sido introduzido exclusivamente por esta instalação e após conferir outros serviços do usuário.
- **Compose:** parar somente `agent` no projeto aprovado; voltar à imagem anterior em HOME compatível. Não apagar volumes nem apontar a imagem antiga para estado incompatível.
- **Dados:** nenhum rollback automático por cópia sobre HOME ativa. Restaurar backup apenas com escritores parados e procedimento validado por domínio. Containers removidos não são dados restauráveis; preservar o necessário antes da remediação.
- **Parar rollout** se houver dupla autoridade, ownership inválido, mudança inesperada de registry/perfis, cleanup sem dono, segredo em log, regressão nanobot, health sem autenticação correta ou necessidade de mudar schema/HOME fora do ADR.
- **Retirada da ponte:** exigir executor MCP F5 homologado em OCI, compatibilidade de HOME/projetos e storage aceita, smoke TUI no destino e rollback ensaiado. Parar o nativo antes de tornar OCI escritor da mesma HOME. Não manter ambos ativos durante a troca.

## 8. Checklist de encerramento

- [x] Adendo da issue corrige contagens, interpretação de portas, premissa de registry e alcance real de Compose.
- [x] Causa reproduzida com sequência/eventos; vínculo histórico declarado inconclusivo quando não houver evidência suficiente.
- [x] Ownership e cleanup compartilhados cobrem conexões, descoberta, refresh, shutdown e fixtures.
- [x] Nenhum UUID operacional provoca reconexão por mudança do comando desejado.
- [x] Zero sobras próprias nos cenários aprovados, incluindo falhas e execução repetida; falhas do Engine deixam diagnóstico recuperável.
- [x] Containers de outros donos, inclusive nanobot e clientes concorrentes, permanecem intactos.
- [x] ADR da ponte aceita, ou dependência F5 explicitamente assumida; instalação nativa não apresentada como contrato definitivo F4.
- [ ] Após reboot autorizado, uma autoridade responde com autenticação no endpoint esperado sem login gráfico.
- [x] O runtime de boot aprovado executa MCP com gates vigentes, ou a issue permanece aberta para esse requisito; health do core isolado não o encerra.
- [ ] TUI conecta à autoridade, administra MCP com credencial própria e cumpre o percurso humano W.b; resultado registrado separadamente da fixture.
- [x] HOME, UID/GID, caminhos canônicos, opt-ins e dados preservados; sem migração implícita.
- [x] Remediação registra candidatos por ID e ações efetivas, ou ausência atual dos avulsos; nenhum total histórico tratado como remoção executada.
- [x] Rollback exercitado em fixture; catálogo/ADRs/checks atualizados quando houver mudanças de fontes incorporadas.
- [x] Issue, runbook, `TEST-GUIDE.md`, F3/F4 e relatórios reconciliados com os resultados, sem fechar gates de F5 ou de Memory por inferência.

## 9. Referências normativas

- [Plano F3](./POSITRONIC_F3_EXECUTION_PLAN.md), especialmente F3.0.1, matriz de aceites e fronteira host/OCI.
- [Plano F4](./POSITRONIC_F4_EXECUTION_PLAN.md), especialmente suporte por capability, F4.F3, F4.F4 e F4.F5.
- [Plano F5](./POSITRONIC_F5_EXECUTION_PLAN.md), executor/transporte MCP no core containerizado.
- [ADR 0003 — autoridade do servidor](../decisions/0003-server-mode.md), [ADR 0004-ter — broker local](../decisions/0004-ter-mcp-local-broker.md), [ADR 0005 — organização de projetos](../decisions/0005-project-organization.md).
- [ADR 0017 — HOME e autoridade remota](../decisions/0017-global-agent-runtime.md), [ADR 0022 — memória global](../decisions/0022-global-memory-evidence.md), [ADR 0029 — exit codes](../decisions/0029-process-exitcode-preservation.md).
- [ADR 0043 — fronteiras](../decisions/0043-core-boundary.md), [ADR 0044 — build e catálogo](../decisions/0044-build-support.md).
- [Contrato OCI existente](../docker-runtime.md), [relatório F3.A](../reports/POSITRONIC_F3_DOCKER_2026-10-19.md), [revalidação F3.8](../reports/POSITRONIC_F38_FORK_PATCHED_2026-10-19.md).
- [Runbook W.b](./POSITRONIC_F3_F301_OPERATOR_RUNBOOK.md), [relatório F3.0.1 ainda stub](../reports/POSITRONIC_F3_MCP_SMOKE_2026-10-20.md), [TEST-GUIDE](../../../TEST-GUIDE.md).
