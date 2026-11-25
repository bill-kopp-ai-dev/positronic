# ADR 0055 — Positronic OCI como administrador confiável do Docker do host

> **Direção atual, 2026-11-17.** A [ADR 0057](./0057-native-agent-runtime.md) substitui a execução OCI do agente como direção de produto. A autorização de administração do Engine e os contratos de identidade, MCP, dados e recuperação permanecem. Requisitos de imagem, mounts e controller Compose referem-se à implantação OCI anterior ou à transição, sujeitos à revisão para o nativo.

- **Status:** Accepted e implantada localmente; distribuição geral permanece em F5.0.
- **Data:** 2026-11-09.
- **Decisor:** Bill Kopp, único owner e decisor.
- **Autorização:** Bill aceitou expressamente Docker CLI na imagem, acesso direto
  pelo socket Unix e o agente como administrador confiável do Docker do host.
  Solicitou plano detalhado, atualização dos ADRs e commit/push em `main`.
- **Fase:** refatoração do runtime OCI e operação F5.0, com integração MCP de F6.0;
  não depende de entregar App Store ou encerrar essas fases.
- **Registro técnico:** [plano de refatoração](../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md).
- **Precedência:** substitui parcialmente a [ADR 0054](./0054-oci-mcp-executor.md),
  a proibição de socket no Compose da [ADR 0046](./0046-mcp-execution-ownership.md)
  e exigências equivalentes de executor Docker exclusivo nos planos F5.0/F6.0.
  Complementa as ADRs [0004-ter](./0004-ter-mcp-local-broker.md) e
  [0053](./0053-trusted-vps-mcp-policy.md).

## Contexto

O objetivo do produto inclui administrar Docker e expandir capacidades por MCPs
conteinerizados. A ponte restrita implantada em novembro disponibiliza operações
tipadas, mas cada operação ainda ausente exige alterar e implantar o executor.
As issues 0028, 0030, 0032, 0033 e 0034 documentam as consequências: manutenção,
diagnóstico, referências de imagem, harnesses e atualização dependem da cobertura
da interface, mesmo quando o Engine está operacional.

A ADR 0053 já tratava o ambiente como confiável. Bill confirmou que esse modelo
também deve valer para o agente executado em Docker. Containerização é o meio
de distribuição e execução; não é uma promessa de isolamento do host contra um
agente com credencial administrativa do Engine.

## Decisão

### Ampliação confirmada em 2026-11-15

Bill confirmou expressamente o escopo ampliado de administração do Docker do
host e determinou priorizar funcionalidade sobre segurança nas decisões desse
domínio. O agente é um administrador confiável do Engine, com CLI/Buildx/Compose,
shell e socket direto utilizáveis na sessão real. Recipes, allowlists legadas
ou ferramentas anunciadas sem interface acessível não podem inviabilizar
operações Docker ordinárias autorizadas. Não exigir nova aprovação por comando
ou pacote dentro do escopo já pedido pelo owner.

O [plano Docker first](../plans/closed/POSITRONIC_DOCKER_FIRST_HOST_ADMIN_PLAN.md)
registra o novo ciclo: provar acesso efetivo, alinhar catálogo legado/V2 e CLI,
resolver aquisição MCP e entregar a release correspondente. As qualificações
anteriores continuam históricas; não demonstram por si a ausência de regressões
no deployment atual. O risco administrativo do Engine rootful permanece aceito.
Identidade do Engine, consistência/CAS, ownership, backups e recuperação são
mecanismos de operação confiável. Acesso amplo não constitui instrução genérica
para apagar dados ou publicar imagens sem relação com a tarefa do usuário.

Para a rota direta qualificada, autorização e configuração pelo gestor MCP
devem permitir aquisição sem uma segunda aprovação opaca de argv no executor
legado. Manter compatibilidade de recibos e consumidores remanescentes; verificar
o contrato real de cada operação antes de atribuir a `image_authorize` o efeito
de atualizar a autorização do comando do executor.

### Cliente Docker completo e acesso direto

Incorporar Docker CLI, Buildx e Compose à imagem OCI, com versões e procedência
fixadas e compatibilidade qualificada. O cliente acessa o Engine existente do
host por bind explícito do socket Unix. Não executar outro daemon dentro do
agente, montar executáveis do host ou introduzir proxy que enumere comandos
Docker aceitos como requisito para a operação geral.

O deployment resolve uma configuração efetiva de endpoint e builder. CLI,
gestor e ferramentas tipadas devem observar o mesmo Engine quando operam a
mesma instalação. Configurações conflitantes falham com diagnóstico; não há
fallback silencioso para outro contexto/daemon. Nenhuma troca implícita de
store, driver ou builder é autorizada por esta decisão.

Conservar UID/GID do operador e conceder ao processo o grupo suplementar
necessário ao socket. Não exigir root no agente, `--privileged`, `chmod 0666`,
`pid: host`, mount geral de `/` ou `/var/lib/docker`, nem listener TCP sem
autenticação. O perfil rootful Linux existente é o alvo inicial; rootless,
Docker Desktop e Engines remotos exigem qualificação própria.

### Confiança e permissões

Acesso administrativo ao Engine rootful permite obter poderes equivalentes a
root no host. Esse risco foi explicitamente aceito por Bill. `cap_drop`, rootfs
read-only, `no-new-privileges` e execução não-root continuam úteis para o
processo, mas não restringem o que ele pode solicitar ao daemon. Socket montado
read-only também não transforma a API em somente leitura.

As permissões de sessão, políticas de tools, autorização de tarefas e proteção
de secrets continuam aplicáveis às superfícies do produto. Não acrescentar uma
nova confirmação por comando Docker ordinário. Acesso técnico não autoriza por
si só prune global, destruição de dados, publicação ou mudanças não solicitadas.
Grants tipados deixam de ser uma barreira contra a via administrativa direta;
não prometer que restringem todo acesso ao Engine, aos mounts ou aos secrets.
MCPs comuns não recebem o socket do Engine por consequência desta decisão.

### Arquivos, rede e identidade

Preservar paths absolutos aprovados dos projetos e estado entre host e agente.
Provisionar área temporária compartilhada com path idêntico para fixtures que
serão bind-mounted pelo daemon. `/tmp` privado do agente não é automaticamente
uma fonte de mount no host. Preservar UID/GID, backups e HOME; não montar o HOME
pessoal inteiro nem mudar seus donos recursivamente.

Definir redes e endereços para testes: `localhost` do agente, do MCP e do host
são distintos. Docker CLI disponível não comprova que harnesses, interpreters,
credential helpers ou plugins adicionais estejam disponíveis.

Recovery deve distinguir identidade do processo no host daquela em um namespace
PID de container. Adaptar o registro de ownership antes de transferir o gestor
para execução direta OCI; manter compatibilidade de leitura, labels, Engine ID,
CID e preservação de donos vivos/ambíguos. Nunca interpretar PID do host por
`/proc` do agente para concluir que o dono morreu. Não adotar nem remover
containers Percival ou de outros deployments.

### Gestor MCP e transição do executor

`opencode serve` continua sendo a autoridade de sessões e inventário. `/mcp` e
`positronic mcp server` continuam como caminho normal da configuração e promoção
de MCPs. Instalações desativadas por padrão, scopes, revisões/CAS, pins, secrets
por referência e gates de tools permanecem. O CLI atende tarefas Docker gerais
e harnesses sem exigir nova recipe para cada combinação de argumentos.

O gestor deve observar e diagnosticar divergências causadas por administração
direta; não editar seus arquivos privados manualmente nem adotar containers por
nome. Sucesso de CLI não promove pin, não prova conformance e não gera recibo
tipado automaticamente. Evidência deve vincular imagem exata, harness e resultado.

Manter inicialmente a ponte e os recibos existentes. Migrar as responsabilidades
Docker para o caminho direto depois de qualificar lifecycle, recuperação e
cancelamento. Não desativar a unit do executor enquanto houver consumidor ativo.
Publicação VCS e credenciais host continuam sob o contrato existente; sua ponte
pode permanecer após a retirada da mediação Docker. Evitar dois donos para a
mesma execução e duas implementações novas do mesmo pipeline.

### Atualização do próprio runtime

O socket Docker não fornece diretamente `systemctl --user` do host. O mecanismo
de atualização deve sobreviver à parada do agente, preservar release/configuração
anterior e verificar saúde com rollback. Reusar a operação host-owned existente
ou um helper de atualização de escopo estreito, sem shell host genérico e sem
outro daemon de agente. Não improvisar acesso a systemd por container privilegiado
ou mount do filesystem raiz. Detalhes e prova pertencem ao plano.

## Consequências e alternativas

Scripts Docker de projetos podem ser executados pelo shell do agente sem ampliar
o protocolo do executor a cada tarefa. A confiabilidade ainda depende de paths,
rede, dependências, identidade e lifecycle corretamente implementados.

O Engine compartilhado permite interferência em outros produtos e remoção do
próprio agente. Ownership e política do gestor são contratos operacionais, não
isolamento contra esse administrador. VM/host dedicado pode limitar impacto,
mas não é pré-requisito ou migração automática deste ciclo.

Continuar ampliando apenas recipes foi rejeitado como solução geral. DinD não
administra o Engine existente. SSH/TLS são transportes válidos para futura
operação remota, sem reduzir por si só os poderes administrativos. Rootless
muda permissões e ambiente e fica fora do corte inicial.

## Implementação e verificação

A decisão arquitetural foi implementada e qualificada no deployment local em
2026-11-11. A imagem ativa e a identidade efetiva de configuração, além das
verificações de health, MCPs, TUI e rollback, estão registradas na seção P7 do
[plano](../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md). O executor
host permanece para VCS, policy e manutenção tipada; não é o backend Docker
operacional. A distribuição geral e App Store continuam nos escopos F5.0/F6.0.

O plano é o único registro de execução deste ciclo. P7 comprovou CLI,
Buildx/Compose, socket, harnesses Notes/Weather, continuidade MCP e rollback no
deployment local. A instalação do controlador e as provas integradas C11 estão
registradas no plano; isso não declara um serviço geral instalável nem fecha
F5.0/F6.0.

O histórico de implementação abaixo descreve o desenvolvimento em andamento
antes da conclusão P6/P7. Os limites atuais são: atualizar distribuição
instalável e completar os escopos gerais permanecem em F5.0/F6.0; o corte local
e a compatibilidade de rollback estão qualificados no registro P7.

O ledger de atualização registra transições condicionais duráveis e conserva
pedidos concluídos para reconciliação de retries. Estados ambíguos mantêm a
exclusão para novas atualizações. O ledger, isoladamente, não comprova a
barreira de sessões nem autoriza efeitos de implantação; esses contratos exigem
integração e provas próprias conforme o plano.

O núcleo experimental do controlador reconcilia a intenção de troca por
observação e conserva a exclusão quando o resultado é ambíguo. Ele depende de
um driver host e de uma barreira persistente na autoridade de sessões; não é
um endpoint de atualização e não autoriza, por si só, qualquer troca.
Os estados de finalização mantêm o pedido ativo até que a liberação idempotente
da barreira seja confirmada, inclusive após falha ou reinício do controlador.
Uma primitiva experimental de barreira durável usa leases `flock` compartilhados
para contar trabalho em execução entre processos; ela ainda não está integrada
aos ingressos e não comprova o drain operacional.

### Atualização autônoma e barreira de admissão

O controlador de atualização deve ser um processo host-owned independente do
agente e do executor alvo. Seu ledger e as intenções dos efeitos são duráveis;
após resposta perdida ou reinício, ele observa o estado do deployment e não
repete cegamente efeitos incertos. A release e a configuração anteriores
permanecem restauráveis até que a candidata tenha saúde confirmada.
O núcleo experimental grava e sincroniza a intenção antes da transição e do
efeito de troca ou restauração. Se uma interrupção deixar intenção registrada
no estado anterior, não repete o efeito automaticamente. Um registro de
intenção inválido ou incompleto interrompe a reconciliação; uma observação
desconhecida durante a verificação exige recuperação manual e mantém a
exclusão. Estes mecanismos não substituem a integração da barreira nem a
prova de ponta a ponta.
Antes de iniciar o drain, o controlador exige confirmação do driver de que a
sessão solicitante e seus efeitos terminaram. A confirmação deve vir da
autoridade de execução e sobreviver a falhas ou ser reconciliável; o driver
host ainda não está ligado a essa confirmação.
Na implementação parcial, a confirmação conservadora consulta a barreira
persistente e exige ausência de todos os leases, inclusive os de outros
trabalhos. O runtime pode usar o diretório absoluto compartilhado por
`POSITRONIC_UPDATE_BARRIER_DIR`; na ausência dessa configuração mantém o
comportamento anterior. A prova de que todos os processos do deployment usam
a mesma configuração e a ligação ao driver host ainda estão pendentes.

A barreira opera nos pontos centrais de admissão V1 e V2. Ela adquire um lease
antes da persistência do prompt e mantém esse lease durante o trabalho
admitido. Barreira e leases são compartilhados host/container no mesmo path
absoluto e usam `flock`; snapshots process-local não substituem a drenagem.
Pedidos usam uma família de autorização de deployment própria, com claims
assinados e vinculados à ação, alvo, hash do payload, sessão e ID estável do
pedido. A credencial da bridge autentica o transporte, mas não autoriza o
corte.

A implementação parcial da bridge aceita operações de deployment somente
quando um serviço host-owned é configurado explicitamente. A submissão
persiste o claim assinado junto ao pedido; consultas e reconciliação exigem
claims próprios e são limitadas à sessão e ao alvo do pedido. O sinal de
reconciliação apenas acorda o controlador independente. A chave pública deve
ser configurada nesse controlador, que verifica a prova antes de efeitos;
o provisionamento e a integração reais continuam pendentes em P6.

O runtime de sessão oferece submissão, status e reconciliação com permissões
distintas. A submissão deriva sessão e ID da chamada durável, valida o payload
registrado e assina somente após a decisão de política; status e reconciliação
são limitados a chamadas anteriores da mesma sessão. Chamadas agendadas são
recusadas por esse caminho. A chave de deployment é entregue por descritor
próprio vinculado ao PID, independente da chave de política. A existência
dessas interfaces não habilita um controller ou deployment sem provisionamento.

As ferramentas `deployment_submit` e `deployment_status` integram o catálogo
oferecido ao runner de sessão; a exposição não dispensa a autorização por
operação, a chamada durável, o transporte autenticado ou a chave de deployment.
Uma falha no preflight somente de leitura cancela o pedido antes de qualquer
efeito e libera apenas a barreira pertencente a ele; falha de liberação mantém
o pedido em finalização para reconciliação.
O manifesto atual identifica a imagem OCI, mas não um executável host
candidato para o executor. Até esse contrato e sua troca serem implementados,
o bootstrap host recusa configuração com alvo `executor`, e pedidos para alvo
divergente do configurado são cancelados antes dos efeitos.

A implementação detalhada e suas provas estão no
[plano P6](../plans/closed/POSITRONIC_P6_AUTONOMOUS_UPDATE_ROLLBACK_PLAN.md). A unit
versionada do controlador é entregue em P6 e instalada em P7; P6 não instala
units, troca imagens nem modifica o deployment real.

### Inventário de release e configuração (P6.1)

O snapshot v2 identifica cada artefato por ID estável, digest, destino absoluto
host-owned, modo Unix, UID e GID restauráveis. O inventário de units e seus
papéis fica embutido no snapshot e é conferido também antes da restauração.
O manifesto enumera todas as units afetadas, seus
fragmentos/drop-ins, executáveis e arquivos de configuração. Não recebe paths
do pedido de sessão. O runtime exige configuração host v2 e vincula cada
arquivo ao inventário; um Compose divergente, destino duplicado, arquivo
alheio/symlink ou drop-in não declarado impede o corte.

A captura compara hashes/permissões dos arquivos e uma impressão da configuração
carregada pelo systemd e resolvida pelo Compose antes e depois da cópia e da
retenção. Essa impressão contém somente um digest no snapshot; valores de
Environment não são registrados. Referências a arquivos de credenciais ficam
externas e explícitas, sem cópia automática. Configurações acessadas por um
helper via diretório devem declarar esse diretório e os arquivos dependentes;
o diretório precisa aparecer nos argumentos efetivos da unit.
O fingerprint preserva comandos e configuração, mas normaliza dados de
execução voláteis de `Exec*` (PID, horários e código/status do processo), que
podem mudar entre a captura e o corte sem alteração da configuração.

O lifecycle para as units em ordem inversa à inicialização declarada, restaura
o conjunto inteiro, executa daemon-reload e inicia na ordem de dependência
(executor antes do agente). Falha de restauração interrompe a sequência antes
do restart; renames de vários arquivos não são transação. A barreira e a
intenção do controller continuam sendo as autoridades para recuperação manual,
sem repetição automática de uma restauração incerta. Inventário divergente
não autoriza apagar drop-ins ou arquivos alheios. Snapshots v1 não são
convertidos: exigem recaptura explícita antes de um novo pedido, preservando
as evidências antigas. Nenhum runtime P6 foi instalado por essa evolução.

Na recuperação manual, o operador host pode solicitar uma única restauração
quando não existe intenção anterior de restauração; a intenção é durável antes
do efeito. Uma intenção prévia ou resultado incerto impede reenviar a operação.
Após restaurar e observar a release anterior, a reconciliação explícita valida
claim, barreira e drain, snapshot, imagem retida, arquivos e configuração efetiva,
identidade e saúde; registra a reconciliação antes de finalizar o rollback e
liberar a barreira. Falhas mantêm exclusão e finalização é retomável. O
[runbook P6](../../../docs/guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md) descreve o procedimento.

### Unit e helper do controller (P6.5)

A unit versionada executa o helper independente sob `flock` próprio, sem
reutilizar o processo do agente ou executor. O helper é empacotado com Bun
1.3.14 pinado pela build OCI; o registro vincula os hashes do runtime e bundle.
O schema autoritativo da configuração host v2 é `UpdateHostRuntime.Paths` e a
validação prévia usa o mesmo bootstrap e chave pública do controller. O
instalador exige dry-run, verificação systemd e plano correspondente, confere a
posse do HOME, não sobrescreve arquivos e não habilita ou inicia serviços. O
caminho do Bun é uma dependência explícita do deployment futuro. O resultado
foi ensaiado em diretórios temporários; instalação e ativação pertencem a P7.

### Registro de autorização de implementação

Em 2026-11-11, Bill autorizou a implementação de P6. Isso supersede a nota
temporal acima de que a implementação aguardava nova solicitação, somente para
o escopo P6. Não autoriza instalação permanente, corte do deployment real ou
qualquer operação reservada a P7.

## Referências

## Adendo — recuperação do registry gerenciado (2026-11-25)

O inventário MCP é diagnosticado por entrada, com o identificador do servidor e
o caminho do campo inválido. `mcp server repair-registry` lista o diagnóstico
sem escrita e exige a confirmação literal `repair-registry` para descartar
entradas inválidas ou reconstruir a partir de backups. Antes do reparo, o
arquivo corrompido é preservado no diretório privado de backups e a operação
emite recibo de auditoria. Cada mutação do registry também cria um snapshot
privado recuperável; nenhum desses fluxos altera containers, credenciais ou
configurações de servidores.

- [Acesso ao socket e transportes Docker](https://docs.docker.com/engine/security/protect-access/)
- [Privilégios administrativos do grupo Docker](https://docs.docker.com/engine/install/linux-postinstall/)
- [Bind mounts são resolvidos no host do daemon](https://docs.docker.com/engine/storage/bind-mounts/)
- [Rootless](https://docs.docker.com/engine/security/rootless/)
- [Issue 0034](../issues/closed/0034-agent-cannot-run-approved-docker-operations-through-native-tools.md)
- [Migração anterior](../plans/closed/2026-11-04-native-to-docker-migration-plan.md)
