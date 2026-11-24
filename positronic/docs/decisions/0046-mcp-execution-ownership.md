# ADR 0046 — Ownership das execuções MCP e ponte nativa de boot

> **Direção atual, 2026-11-17.** A [ADR 0057](./0057-native-agent-runtime.md) define o agente nativo como direção permanente para instalação local ou VPS. A unit nativa existente é ponto de partida a qualificar, com `opencode serve` como autoridade. Os contratos de ownership e recovery MCP permanecem. A revisão e o adendo OCI abaixo registram a implantação anterior e a compatibilidade durante a transição.

> **Revisão de 2026-11-09:** a [ADR 0055](./0055-trusted-host-docker-access.md)
> substitui a proibição de socket Docker no Compose pelo acesso administrativo
> direto no agente OCI. Ownership por execução, CID/labels, preservação de dono
> vivo/ambíguo e cleanup dirigido permanecem. A implementação de identidade e
> recovery deve ser adaptada e provada para namespaces OCI antes da migração:
> PID de host não pode ser validado pelo `/proc` privado do agente. A ponte
> nativa abaixo é histórica; o estado implantado e o corte futuro são tratados
> no [plano de refatoração](../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md).

- **Status:** Accepted para implementação; ativação no host após validação.
- **Data:** 2026-10-20.
- **Autorização:** operador pediu executar o plano da issue 0015 nesta sessão.
- **Fases:** lifecycle F3; ponte de disponibilidade F4, temporária até F5.

## Decisão

Manter `opencode serve` como autoridade. A capability MCP adquire uma execução
Docker com identidade UUID, labels opacas da HOME, CID e registro privado
atômico em `mcp/executions/`. Inventário/perfis v2 e gates permanecem vigentes.
O registro contém boot ID, PID e início Linux do processo, contexto Docker e
ID do Engine; não contém env, argv da imagem ou credenciais.

Separar `docker create` de `docker start --attach --interactive`: a aquisição
publica ownership antes de criar, aguarda a resposta de create e só então
entrega o transporte. Assim cancelar a conexão não permite uma criação tardia
sem registro. `--rm`, `--pull=never`, entrypoint e isolamento são preservados.
O transporte da aplicação fecha o CLI e remove somente o CID cujas labels
coincidem com a execução e HOME. Consulta posterior ao Engine confirma remoção.
Falhas preservam registro `cleanup-pending` e geram diagnóstico sem stderr bruto.

Recuperar automaticamente somente registros de dono comprovadamente morto no
mesmo host (machine ID, boot ID, PID e start time). Dono vivo ou ambíguo é
preservado. Engine/contexto divergente impede remoção. Conexões concorrentes
têm ownership independente. Nenhuma remoção por imagem, nome Percival ou prune.
Recuperação é idempotente, inclusive entre processos; labels/CID são conferidos
antes de cada remoção e ausência só é sucesso quando o Engine respondeu.

A descrição desejada do MCP continua determinística. UUID, CID e contexto
efêmero são adquiridos no start, fora de `activeConfigs`/`refreshKey`.
Serializar operações de troca/refresh por instância protege o store de clientes.

Para o host atual, autorizar ponte **opt-in** `systemd --user` que supervisiona
um binário nativo fixado por hash, no UID/HOME existentes, com Docker CLI local.
Na decisão de 2026-10-20, essa era uma exceção temporária a F4.F3 antes do executor F5; a direção atual é nativa conforme 0057. Naquele momento, o Compose seguia o contrato OCI sem socket Docker, posteriormente alterado pela ADR 0055. Não migrar HOME, semear
config por cima da existente ou ativar timers/capabilities por consequência.
Lock por HOME, senha por arquivo privado, loopback, cleanup e rollback são
parte do launcher. Boot sem login usa linger explícito. Reboot real requer
janela do operador, pois interrompe outros produtos deste host.

## Reuso e consequências

Reutilizar StdioClientTransport do SDK, finalizers Effect, Docker Engine e
systemd; sem outra dependência ou daemon. A pesquisa de forks existente não
oferece ownership/recuperação equivalente. O helper Docker fica na capability;
a adaptação SDK fica na aplicação. Ownership operacional não é nova identidade
de Session, EventV2 ou migração do registry.

Limites: crash durante create pode exigir reconciliação posterior. Registro
ambíguo ou Engine indisponível é falha observável; não inventar cleanup bem
sucedido. Docker fora de Linux não satisfaz a prova de morte `/proc` e exige
remediação explícita. Boot canônico OCI não prova disponibilidade MCP.

## Verificação

Fixture adversarial no Engine real: EOF, falha/timeout, CLI morto, dois donos,
SIGKILL/recovery e Engine indisponível; fixture F3.0.1 repetida e concorrente.
Testes de lifecycle da aplicação, tipos, catálogo e replay. Registrar resultados
e pendências no relatório da issue 0015, sem atribuir os avulsos históricos a
esta causa sem eventos/IDs suficientes.

## Referências

- [Plano histórico](../plans/closed/POSITRONIC_ISSUE_0015_BROKER_BOOT_AND_MCP_LIFECYCLE_PLAN.md)
- [Aceites operacionais consolidados](../plans/closed/POSITRONIC_NATIVE_MCP_ACCEPTANCE_PLAN.md)
- [Broker vigente](0004-ter-mcp-local-broker.md)
- [Família MCP](0042-mcp-skills.md), [HTTP](0038-http-sdk.md), [CLI](0037-cli-commands.md)

## Adendo — issue 0016 (2026-10-20)

O operador autorizou executar o plano da issue 0016. A ação `attach` da
ponte nativa transmite sempre `--dir`: na ausência de escolha explícita,
usa `home` da configuração privada. Diretórios locais explícitos são
resolvidos no cwd original do chamador e validados antes do exec. Opções
vazias, repetidas ou negadas falham no preflight. O caminho `cli` conserva
o attach upstream, inclusive destinos remotos.

Detach encerra somente o cliente. Fixtures que criam contextos exclusivos
encerram seus clientes e chamam `POST /instance/dispose` com o diretório
explícito, sem workspace. O finalizer existente fecha os transportes MCP;
a prova de cleanup consulta o Engine e os registros por HOME e contexto.
Falhas de leitura, registro inválido e Engine indisponível impedem aceite.
O contexto persistente conserva seus CIDs e permanece funcional durante o
descarte de outros contextos. Recovery continua preservando donos vivos.

A seleção fica no wrapper; o fallback HTTP e o cache compartilhado mantêm
seus contratos. Rollout exige uma release nova e backup com a autoridade
parada; a remediação anterior usa descarte dirigido da instância indevida.
Resultados e limites ficam no relatório da issue 0016.

## Adendo — issue 0017 (2026-10-20)

O broker distingue setup do perfil de disponibilidade MCP observada na
instância. O identificador apresentado é derivado do `refreshKey`; argv,
env, paths e credenciais não são publicados. Um cliente desconectado ou cuja
geração diverge não satisfaz `Ready`. Esta observação não muda ownership,
recovery, labels, CID ou regras de cleanup da ADR.

### Diagnóstico e acesso do usuário da imagem

Cada tentativa passa a ter UUID de correlação e evento lifecycle durável;
adquirir a execução prova create, não handshake. O transporte drena stderr
antes do start e conserva até 8 KiB em memória; somente texto reconhecido
por allowlist é publicado. A recusa de vault do Notes é registrada com
`container-vault-access-denied`, etapa `initialize`, execução e tentativa.
Outros erros recebem código de etapa, sem publicar saída arbitrária. Timeout
de create conserva `container-create-unknown`, sem inventar ausência.

`Ready` também consulta o Engine fixado e exige CID/labels correspondentes
em execução. A inspeção administrativa sinaliza labels Percival sem atribuir
ownership. Bind mounts exigem preparação explícita para UID/GID da imagem;
a validação de acesso no host continua sendo somente uma verificação do
broker. A remediação do vault deve usar ACL/ownership restritos, com backup,
sem `chmod 0777`, sem trocar usuário da imagem ou adotar containers antigos.

## Adendo — ownership entre namespaces OCI (P3, 2026-11-10)

Sob a ADR 0055, o backend `direct` usa o mesmo Unix `DOCKER_HOST` da CLI,
sem `DOCKER_CONTEXT` concorrente. A variável `POSITRONIC_MCP_DOCKER_BACKEND`
seleciona `direct` ou `bridge`; na ausência dela, conserva o comportamento
anterior. A seleção afeta apenas operações Docker do gestor. VCS, policy e
manutenção continuam podendo usar a ponte host autenticada.

Registros v2 preservam run UUID, hashes HOME/contexto/server, CID, Engine,
boot/PID/start, namespace PID, nonce por processo e instância host/OCI. No alvo
rootful Linux, o CID da própria instância vem do mountinfo de `/etc/hostname`
e é verificado por inspect no Engine selecionado; identidade incompleta impede
aquisição. Não montar machine-id host nem consultar PID host pelo `/proc` OCI.

Cada run mantém um `lease.flock` no descritor do próprio processo, via Linux
`flock`/Bun FFI e libc glibc. O registro fixa device/inode. Recovery só remove
recursos após adquirir o mesmo inode, verificar Engine atual e registrado,
HOME/run/CID e labels de owner/instância. O kernel libera o lease quando o
processo morre, independentemente do namespace ou reutilização de PID. Lease
ausente, trocado ou ocupado, Engine divergente/indisponível e identidade
incompleta preservam evidência; a posse corrente do próprio processo pode ser
reportada como viva. Um create incerto sem CID nem recurso observado conserva
tombstone. Não existe retry automático do efeito de create.

Um lock de backend por HOME impede dois processos novos de adquirir execuções
simultaneamente; diferentes runs no mesmo processo compartilham essa posse.
O inventário usa `registry.flock`, sem unlink, para todos os escritores novos.
Registros v1 sem namespace e o antigo `registry.lock` permanecem ambíguos e são
preservados. Esses locks novos não excluem escritores antigos: o corte exige
drain/parada coordenada de todos eles, conferência dos registros e ausência do
lock antigo antes de iniciar o novo backend. Rollback para código que só lê v1
exige drenar/remover execuções v2 próprias primeiro. A execução e os limites de
qualificação ficam no plano ativo; este adendo não registra um corte instalado.

## Adendo — execução compartilhada por holders no servidor global (2026-11-24)

A frase "Conexões concorrentes têm ownership independente" acima descreve o
comportamento anterior a esta mudança. Ela passa a valer por escopo: um
servidor `scope: "local"` mantém uma execução por diretório de cliente, porque
a configuração resolvida depende do diretório. Um servidor `scope: "global"`
passa a ter uma execução viva por `(home, servidor, comando)`, compartilhada
por todos os clientes que o adquirem.

O lease continua com um único dono. O processo que segura `lease.flock` é o
dono do registro, com `nonce`, `pid`, device e inode; cada cliente que entra
na execução viva é um holder desse lease, não um segundo dono. Fechar um
cliente remove só o seu holder. A execução encerra quando o último holder
fecha, e só então o cleanup confere identidade, Engine e labels antes de
remover o container e o registro.

O label `io.positronic.context` conserva o primeiro contexto, porque o Docker
não altera labels depois do `create`. O registro passa a listar `holders` e
`contexts`, e a auditoria registra a entrada de cada holder com o código
`shared-execution`, para distinguir "vários clientes no mesmo container" de
"vários containers para o mesmo servidor". A verificação de identidade passa a
validar o conjunto de contextos, não um contexto único.

A duplicação anterior vinha do destino `selection: "project"` da sessão, que
troca o diretório da instância e fazia o gerenciador adquirir o mesmo servidor
global uma vez por diretório. Com o compartilhamento, os dois contextos
convergem para a mesma execução. Descartar a instância do projeto não é a
correção: o destino persistido da sessão recriaria o segundo conjunto.

O registro da execução e as regras de cleanup, recovery e preservação de dono
vivo ou ambíguo seguem os adendos anteriores deste documento. A escolha, a
evidência em fixture e a leitura na release instalada estão no
[Plano 12](../plans/closed/12-POSITRONIC_ISSUES_0045_0047_SESSION_LIST_STREAM_AND_MCP_PLAN.md).
