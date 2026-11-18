# ADR 0054 — Executor MCP restrito para o agente OCI

> **Direção atual, 2026-11-17.** A [ADR 0057](./0057-native-agent-runtime.md) substitui o agente OCI como direção de produto. Esta ADR mantém os contratos tipados de VCS, policy, manutenção, identidade, recibos e recuperação enquanto forem utilizados. O transporte e os detalhes específicos de OCI são históricos ou transitórios e sua integração ao nativo deve ser qualificada antes de remover consumidores.

> **Revisão de 2026-11-09 — parcialmente substituída pela [ADR 0055](./0055-trusted-host-docker-access.md).**
> Bill aceitou o agente OCI como administrador confiável do Docker do host, com
> CLI/Buildx/Compose na imagem e socket Unix direto. Deixam de reger o desenho
> alvo a exclusividade do executor para Docker e a proibição de CLI/socket/argv
> Docker geral no agente. A ponte implantada e os resultados abaixo permanecem
> históricos e operacionais até a migração qualificada; VCS host, recibos,
> credenciais, CAS, identidade e proteção de dados continuam aplicáveis.
> O [plano de refatoração](../plans/closed/POSITRONIC_HOST_DOCKER_ACCESS_REFACTOR_PLAN.md)
> define a transição. Aceitação da decisão não significa implantação realizada.

## Elegibilidade por projeto registrado — 2026-11-06

As policies do executor devem resolver grants VCS e de build a partir dos
projetos válidos no registry de `@positronic/projects`, sem repetir uma lista
de nomes por projeto. O executor valida novamente identidade e raiz host em
cada admissão; cache de descoberta e TUI não são autoridade. Policies legadas
continuam legíveis durante a migração. Perfil de operação, credenciais, checks,
receitas técnicas e associação a servidor MCP permanecem explicitamente
separados do grant. Build/scan pode atender projeto sem servidor MCP; promoção
e remoção continuam exigindo associação e ownership verificados. O contrato e
a execução estão registrados no [plano de grants](../plans/closed/POSITRONIC_CAPABILITY_REGISTERED_PROJECT_GRANTS_PLAN.md).

- Data: 2026-11-05.
- Status: Accepted historicamente; parcialmente substituída pela ADR 0055 para acesso Docker e fronteira de confiança OCI.
- Autorização: Bill solicitou executar a etapa 3 do plano de migração nativo/Docker.

## Contrato

`opencode serve` continua sendo a única autoridade de sessões e inventário.
Um executor no host, no UID do operador, reutiliza `ManagedServers` e
`Executions` (ADR 0046). Somente ele acessa Docker. O agente recebe um socket
Unix privado e uma credencial aleatória por arquivo, nunca o socket do Engine.
Diretório do socket 0700, socket 0600, token 0600; mounts explícitos no agente.
Não existe listener TCP nem API de shell ou proxy genérico do Docker.

O protocolo v1 usa uma linha JSON autenticada, limitada a 1 MiB. As operações
são: inspeção de imagem por identidade fixada, consulta somente de leitura das
labels legadas, aquisição de imagem já autorizada em capabilities.lock,
recover, acquire, observe, close e attach. Acquire compara o argv recebido com
o comando reconstruído pelo gestor a partir do inventário e perfil salvos;
não aceita flags, mounts, imagens ou variáveis arbitrários. Drafts de discovery
precisam ser salvos pela interface administrativa antes de execução OCI.

Attach responde uma linha de controle e então transporta stdin/stdout binário
em conexão dedicada, com backpressure; stderr fica no host, sem publicação
arbitrária. Desconexão encerra o transporte e libera o CID por labels conferidas.
Uma aquisição sem attach expira em 30 segundos. Close é idempotente. Falha não
reenvia mensagens MCP nem repete chamadas remotas de resultado incerto.

Ownership, Engine, CID, PID/start time, machine/boot ID e recuperação ficam
no namespace do host. O executor recupera apenas donos comprovadamente mortos;
não adota nem remove containers Percival. Reinício do executor exige reconexão
do agente; morte abrupta deixa registros recuperáveis pelo próximo executor.

HOME lógico, projetos e fontes de mounts conservam paths absolutos do host
por binds explícitos. UID/GID do processo OCI são os do operador; não há chown
recursivo do HOME pessoal. Durante uso do estado real, o serviço nativo fica
parado. A ponte não migra inventário, schemas nem credenciais.

Um supervisor de disponibilidade consulta a API autenticada do agente após
health e reconcilia o contexto global e as atribuições locais habilitadas,
sem depender da TUI. Reconciliação usa os contextos existentes da aplicação;
não cria atribuições nem ativa instalações desabilitadas. O launcher cliente
usa a mesma imagem do servidor e transmite o diretório do chamador.

## Verificação

### Descoberta e tools nativas — 2026-11-06

Bill autorizou executar o [plano de descoberta](../plans/closed/POSITRONIC_CAPABILITY_RUNTIME_DISCOVERY_TOOLS_PLAN.md).
A aplicação acrescenta `runtime_capabilities`, `vcs_status`, `vcs_publish`,
`vcs_operation`, `image_build`, `image_scan`, `image_job`, `image_authorize` e `image_remove`
nos registros V2 e legado; a versão do SDK da TUI não identifica, por si só,
o runner usado. O produtor de System Context permanece na extensão Positronic,
com o mesmo serviço de descoberta usado pelas tools e pelo prompt legado.
Nenhum endpoint público, daemon, storage ou namespace de execução novo é criado.

Para operações de projetos registrados, o identificador explícito do projeto
resolve somente o root host validado pelo registro e define o escopo da
hierarquia de permissões. Nome de repositório, ID de receita ou root OCI não
substituem essa identidade nem servem como fallback. A raiz OCI mapeada da
receita é usada apenas como contexto de execução de imagem. Uma sessão global
pode selecionar explicitamente um projeto registrado, sujeita às regras
herdadas/sessão e aos grants explícitos do schedule; alvos ausentes, ambíguos
ou divergentes são negados.

As respostas públicas são projetadas por schemas. Descoberta separa ponte
configurada, anúncio de grant, decisão da sessão e saúde remota não sondada;
VCS e manutenção falham independentemente. Cache de anúncios em memória:
15 segundos, até 32 chaves deployment/token-file/diretório; refresh explícito
e mudanças de chave descartam a visão anterior. Permissões são reaplicadas
depois do cache. Cada consulta tem timeout de socket de 750 ms e limite total
de 1 s, e o resumo do turno tem orçamento de 2 s e texto fixo curto. Não há
SSH/Engine health a cada turno nem cache de autoridade da sessão.

As ações de permissão são os nove nomes das tools, com recurso `*` para
descoberta, `projeto/repositório/ref` para VCS e `projeto/receita` para imagens,
representadas pelas regras abertas `Permission.V1.Rule`. A operação conserva
também a regra `bash` do CLI canônico correspondente; publicação/build respeitam
negações explícitas de `git push origin <branch>`/`docker build <diretório>`.
A descoberta é preliminar: o payload concreto é reavaliado antes de efeitos.
O grant host continua final. A hierarquia é consultada pelo identificador
explícito do projeto registrado e resolve somente o root host validado pelo
registro; nome de repositório, ID de receita e root OCI não substituem essa
identidade nem servem como fallback. A raiz OCI mapeada da receita fica restrita
ao contexto de execução do build/scan. Uma sessão global pode selecionar um
projeto registrado explicitamente e continua sujeita às regras de sessão e aos
grants explícitos de schedules. Resolução ausente, ambígua ou com seletores
divergentes nega a operação. V2 mantém o dispatcher
V2 para decisões permitidas e usa uma única solicitação do dispatcher de
hierarquia existente quando a policy exige ask, com origem canônica da chamada.
Não se expõe `managedServers`, que continua operator-only.

No V2, o runner persiste input e IDs da chamada antes da execução. No legado,
o SDK pode iniciar a tool antes do consumo do evento `tool-call`: a tool usa
o callback oficial `ctx.metadata` para persistir argumentos e identidade antes
de carregar histórico ou despachar a ponte. O requestId é
SHA-256 de versão, sessão, mensagem e callID; o ID host conserva a fórmula
existente projeto/repositório-ou-receita/sessão/requestId. A tool exige a
chamada persistida exata antes de submeter. Descoberta recupera os handles do
histórico completo, inclusive após compaction/restart e sem primeira resposta.
Não se deduplica intenção distinta apenas pelo payload. `retryOf` precisa
referenciar chamada desta sessão e payload idêntico e faz somente status;
nunca reenvia efeito. Uma nova intenção no mesmo alvo observa o job anterior;
estado ativo/incerto/interrompido bloqueia nova submissão. Uma resposta perdida
exige inspeção e intenção distinta explícita para continuar após estado
terminal. Rejeições conhecidas anteriores a efeitos não viram jobs fantasmas.
O ledger host permanece canônico; cancelar transporte não promete rollback
nem cancelamento do job. Qualificação e implantação são estados registrados
no plano, não inferidos da presença da implementação.

### Extensão VCS — issue 0031, 2026-11-06

Bill autorizou executar o [plano 0031](../plans/closed/POSITRONIC_ISSUE_0031_AGENT_CANNOT_PUBLISH_TO_REMOTE_VCS_PLAN.md).
A extensão é opt-in por `POSITRONIC_EXECUTOR_VCS_POLICY_FILE`, separado das
policies MCP e de manutenção. Ausência mantém VCS indisponível, sem mudar as
concessões existentes. Bill aprovou D1: lease exato interno exclusivamente como CAS, com FF
obrigatório e sem reescrita. A qualificação e implantação ficam no plano;
a aprovação do contrato não substitui os resultados operacionais.

Operações tipadas `vcs-capabilities`, `vcs-observe`, `vcs-dry-run`,
`vcs-publish`, `vcs-status` e `vcs-reconcile` são autenticadas pela mesma ponte.
Policy privada fixa projeto/repositório, root host, destino canônico, refs
existentes exatas, formato dos objetos, perfil SSH, checks e limites. Não
oferece paths, URLs, argv, criação/exclusão de refs, tags ou force ao cliente.
Não vincula publicação a receita Docker. CLI: `positronic mcp vcs`.

O pedido fixa expected OID e target OID completos, sessão declarada e
requestId. Ancestralidade FF é obrigatória sobre objetos privados imutáveis;
CAS precisa também detectar escritores externos. A implementação preparada
usa lease exato interno, conforme D1 aprovada e registrada no plano; nunca
há opção de reescrever histórico, mesmo que a primitiva de transporte a
permitisse. Um resultado Git `up-to-date` após observação de outro OID não
é atribuído à operação como publicação bem-sucedida.

Somente arquivos regulares da base de objetos são copiados para staging sob
limites. Não se importa configuração, hooks, alternates, grafts ou refs de
substituição do checkout. Um pack alcançável pelo target validado alimenta
separadamente checks e transporte. Dirty worktree não é incluída ou alterada.
Linked worktrees e fontes shallow são recusadas inicialmente.

Hook pre-push do snapshot roda via bubblewrap sem rede, HOME pessoal,
credenciais, sockets host ou arquivos de transporte; apenas ferramentas,
Bun, snapshot e dependências explicitamente declaradas entram no sandbox.
Resultado é vinculado ao target e hash do grant, exigido antes do transporte.
Uma policy `checks.type=none` é exclusiva de projeto sem hook configurado;
pre-push presente ou configuração de hooks/includes local recusa publicação.
Não há `--no-verify`. Esta separação preserva checks sem executar código do
projeto no contexto que possui a chave do operador.

Transporte inicial suporta SSH GitHub não interativo com key/known_hosts
host, verificação estrita, sem forwarding e sem config SSH/Git do checkout;
local bare serve à qualificação. HTTPS não está implementado. Capabilities e
recibos não incluem perfis de autenticação. Status observa a ref remota com
timestamp, declara grafo indisponível e não inventa ahead/behind.

Admissão durável precede efeito. Identidade projeto/repositório/sessão/requestId
deduplica retries exatos e recusa payload conflitante. Owner flock exclusivo
do estado serializa admissão; locks kernel por destino/ref protegem cada
efeito remoto também entre processos. Revogação é relida antes de efeitos.
Não há descarte automático de identidades ao atingir a quota de recibos.

Intenção `publishing` persiste antes do push. Crash/timeout depois dela pode
terminar como `uncertain`; restart e reconciliação nunca reenviam publicação.
Recibo terminal é instalado uma única vez, com fsync e hardlink exclusivo,
ligando OIDs, commits, policy, checks, ator da ponte/UID, sessão e timestamps.
Imutabilidade é da aplicação, sem proteção contra root nem assinatura de
distribuição. Observação remota não prova autoria; já satisfeito tem estado
próprio. Reconciliação adiciona artefato, sem alterar recibo original.

Um resultado incerto bloqueia novos efeitos na mesma ref até reconciliação
observar uma ref diferente do expected original; o novo pedido fixa esse OID
observado. Remoto ainda igual ao expected não prova ausência de efeito pendente
e permanece bloqueado para investigação. Há no máximo 64 observações por job
e 10.000 commits por recibo, para respeitar o limite da ponte.

Recibo privado é a trilha canônica; resumo em `logs/audit.jsonl` tem ID/hash
deduplicável. Falha do espelho não causa novo push. Saída arbitrária de hooks,
Git e servidores permanece privada/limitada e não entra no protocolo público.
Recuperação de autenticação pode exigir manutenção humana da credencial;
não se infere expiração de um exit code genérico. Nenhuma credencial é
renovada ou copiada automaticamente para OCI.

### Extensão de manutenção de projetos — 2026-11-05

Bill autorizou executar o plano 0026–0028. Acrescenta-se a capacidade de
manutenção da issue 0028, sem disponibilizar Engine/socket ou shell genérico
ao agente. A policy de comandos existente conserva os MCPs atuais; um arquivo
host privado separado, `POSITRONIC_EXECUTOR_MAINTENANCE_POLICY_FILE`, define
receitas por projeto: paths host/OCI, servidor dono, Dockerfile, plataforma,
argumentos fixos, limites de contexto/tempo e severidades de rejeição do scan.
O arquivo não é montado no agente. Build é uma concessão explícita para
executar instruções do projeto no builder; não equivale a conceder mounts ou
execução arbitrária de containers no host.

O cliente OCI usa `positronic mcp maintenance`: capabilities, submit, status,
cancel, authorize e remove. A credencial autentica a ponte; a receita host
autoriza o trabalho. `sessionID` é a origem declarada para auditoria do cliente
CLI, não uma credencial nem uma ampliação dos grants. As permissões da sessão
para executar o CLI continuam na tool de shell já existente. Nenhuma operação
aceita shell, executável ou argv de build do chamador.

Submit admite um job por identidade projeto/receita/sessão/requestId; retry
exato consulta o mesmo trabalho. Só há um job ativo e no máximo 128 recibos.
O snapshot registra SHA dos arquivos versionados/não ignorados pelo Git,
incluindo dirty, exclui secrets/estado conhecido e recusa symlinks. Docker
aplica também `.dockerignore`. O manifesto identifica os bytes congelados;
commit sozinho não afirma que a árvore está limpa. A receita Weather traduz
os mesmos argumentos do script canônico (VERSION/GIT_SHA/SOURCE_DATE_EPOCH,
rewrite-timestamp e provenance=false). Novas opções precisam ser incorporadas
explicitamente à receita, sem fallback silencioso.

Logs públicos contêm apenas fases, timestamps e exit codes: saída arbitrária
de compiladores é drenada. Scan JSON e SBOM CycloneDX ficam privados no host;
o recibo expõe hashes e contagem. Severidades vazias significam **report-only**,
não ausência de vulnerabilidades nem aceite de segurança. Timeout/cancelamento
encerra o grupo do cliente; uma falha do executor registra resultado incerto
após restart e nunca repete build/promoção/removal automaticamente. O builder
Docker conserva seus limites de recursos do host; esta extensão não promete
limite de CPU/RAM do daemon por job. Contexto, saída (64 MiB por fase), prazo,
concorrência e número de recibos são limitados.

Somente recibos de build+scan+SBOM concluídos sob a receita vigente autorizam
imagens derivadas. Acquire continua comparando perfil salvo e template host;
somente digest e label de identidade da configuração podem variar para o
servidor da receita. Mounts, env, rede e recursos devem permanecer idênticos
ao template aprovado. Alterar o perfil ou a policy da receita invalida essa
derivação. Promoção/reconfiguração, validação funcional e rollback usam as
APIs existentes do gestor com CAS; `authorize` não promove nem declara teste
funcional aprovado. A imagem original do template continua disponível para
rollback. Remove exige job explícito, imagem sem autorização vigente nem
referência no inventário e remoção Docker sem force; não há prune, remoção de
volumes ou adoção de recursos Percival.

O estado dos jobs deve ficar fora de HOME/projetos montados e privado do UID
host. A implementação não ativa receitas em instalações existentes por
default. Qualificação e alteração da implantação são registradas no plano
de remediação; somente resultados efetivamente executados fecham a issue.

Testar rejeição de autenticação e argv arbitrário, limites do protocolo,
handshake/discovery/call, perda de transporte, aquisição abandonada, recovery,
recriação e persistência OCI, inferência e TUI. Evidência operacional e mapa de
estado ficam no [plano ativo](../../../docs/plans/2026-11-04-native-to-docker-migration-plan.md).
Esta ADR não afirma qualificação antes dos resultados registrados no plano.

### Limite de privilégios da implantação candidata

O executor exige também uma policy imutável em memória, carregada de arquivo
privado do host que não é montado no agente. A policy contém os comandos
aprovados para esta implantação (imagens, mounts, rede, env e recursos).
Acquire precisa coincidir tanto com essa policy quanto com o perfil vigente.
Assim, alterar inventário/autorização no agente não permite obter mounts do
host ou imagens fora do escopo concedido. Tool allowlists e revisões continuam
sob o gestor; mudanças nos comandos exigem atualizar deliberadamente a policy
no host. A candidatura preserva os seis perfis existentes. Aquisição de novas
imagens não concede permissão para executá-las. Stderr é drenado no executor;
mensagens arbitrárias do processo não atravessam a ponte.

### Empacotamento candidato

O build conserva os pins OCI e o snapshot Debian. `Acquire::Retries=0` é
configurado antes de instalações/upgrade APT no builder e runtime, removendo
uma pré-condição de CVE-2026-109518; o arquivo continua no rootfs imutável.
O [tracker Debian](https://security-tracker.debian.org/tracker/CVE-2026-109518)
identifica a condição de retry/redirect e a correção APT 3.0.4. Isso não altera
a versão instalada nem representa correção do pacote no scanner. Outros
riscos residuais precisam de disposição própria para o image ID candidato.
Retries externos contra falhas 503 do snapshot usam um processo APT novo e
`apt-get clean` antes da tentativa seguinte, descartando archives/partial e
seus hardlinks; o retry interno continua desabilitado em cada download.

### Grants VCS de projetos registrados — qualificação em fixtures, 2026-11-07

O teste do resolvedor publica em três remotes bare descartáveis, incluindo um
projeto registrado depois da abertura do executor, sem editar a policy. Na
revisão de 2026-11-07, a configuração e publicação pelo launcher real ainda
estavam pendentes; a qualificação e implantação foram concluídas em
2026-11-08, conforme o [registro de grants](../plans/closed/POSITRONIC_CAPABILITY_REGISTERED_PROJECT_GRANTS_PLAN.md).

### Perfis nomeados de autenticação — 2026-11-07

Policy VCS pode declarar perfis host-only identificados por ID e revisão, com
owners GitHub permitidos e referências locais à credencial SSH. Projetos
registrados selecionam perfil por owner do remote ou override host por projeto;
o override ainda precisa autorizar o owner efetivo. Com mapeamento de owners
configurado, namespace ausente é negado sem fallback. Entrada estática também
pode referenciar perfil. O grant resolvido fixa perfil/revisão no hash de policy,
para que rotação invalide jobs admitidos mas ainda sem efeito. Configuração
legada com autenticação SSH direta segue compatível. Testes e estado do deployment
estão no [plano de grants](../plans/closed/POSITRONIC_CAPABILITY_REGISTERED_PROJECT_GRANTS_PLAN.md).

Recibos de scan carregam também o gate de severidades, findings, versão do
scanner e, quando o scanner os informa, versão e datas da base de vulnerabilidades.
Os hashes do scan e SBOM identificam os artefatos privados retidos no host. Esse
recibo não autoriza nem promove imagem; scan sem gate continua report-only.

Receitas de imagens derivadas do registro podem declarar em `registeredProjects`
um único mapeamento de prefixo `hostRoot` para `agentRoot`. O host valida o
prefixo canônico contra todos os projetos registrados e deriva cada caminho OCI
somente pelo sufixo relativo; sem mapeamento explícito, preserva a igualdade
histórica host/OCI. O modelo continua sem autoridade para enviar paths de host.

### Contrato de grants por projeto registrado — P0, 2026-11-07

O registry Projects validado é a fonte dos grants dinâmicos, sem duplicar
projetos em allowlists host. O executor relê elegibilidade, Git remoto/refs,
policy e permissões antes de admitir efeitos. Configurações legadas permanecem
legíveis até migração deliberada; policy nova é estrita e versionada. Perfil VCS
vem de profile host por owner/override explicitamente configurado, sem fallback
de identidade. Paths de credencial e secrets permanecem no host.
Esse resolvedor também governa o `git clone` autenticado solicitado por
`/projects-clone`; o adapter valida owner/profile antes de rede e recusa se não
estiver disponível no placement. Clones públicos não precisam de perfil.

Defaults de build vêm integralmente do perfil privado do executor: Dockerfile
`Dockerfile`, contexto na raiz registrada, plataforma explicitada pelo perfil
(atualmente `linux/amd64`), rede/limites/gate e demais parâmetros host. A
receita não precisa de associação MCP para build/scan. Projeto pode indicar
Dockerfile/contexto/plataforma relativa em `operations` v1, sempre subordinada
à contenção, symlink checks e limites host; managed server é somente uma
referência sujeita a prova pelo inventory host. Scan exige image ID imutável e
receipt/associação verificável, mas não exige Dockerfile nem rebuild. Ausência
de configuração produz estado por operação, sem confundir não aplicável,
permissão negada, grant indisponível e bridge desconhecida.

P3 preserva um grant de scan para projetos sem Dockerfile; `buildAvailable`
indica a aplicabilidade do build na receita resolvida. Overrides técnicos host
continuam explícitos e seu fingerprint fixa o job. O executor relê a policy
antes de cada comando externo; revogação bloqueia novos efeitos, preservando
consulta, retry de intenção já admitida e cancelamento seguro sem exigir a
policy vigente. Recibos novos registram `operation` e o projectKey host; recibos
legados sem esses campos são lidos como build sem reescrita. Vínculo por recibo
de build exige a identidade do projeto (ou fingerprint exato no legado).
Scan não concede autorização/promoção/remoção. Findings e hashes de scan/SBOM
são preservados também quando o gate reprova a imagem.

A decisão de Bill na issue 0032 substitui a escrita exclusiva por comando local:
policy de execução pode ser alterada pelo agente mediante solicitação do usuário,
por tools nativas e CLI sobre o mesmo backend host. O token comum da ponte,
bearer HTTP e cápsula não concedem escrita administrativa. O contrato abaixo
mantém a diferença entre implementação, qualificação e implantação.


### Diagnóstico e administração pelo agente — issue 0032, 2026-11-08

Bill escolheu backend único no executor, tools nativas como interface principal,
CLI equivalente e a skill `runtime-policy-management`. A execução autorizada e
as evidências estão no [plano 0032](../plans/closed/POSITRONIC_ISSUE_0032_HOST_EXECUTOR_DIAGNOSTICS_PLAN.md).

`runtime_policy_get`, `runtime_policy_update` e `runtime_policy_operation` usam
as regras abertas `Permission.V1.Rule`, registradas também na configuração tipada,
nos runners legado/V2. Recursos são `projeto/família/alvo` e
`defaults/família`; defaults consultam a policy global sem herdar o path do
projeto ativo. O dispatcher de permissões recebe o mesmo escopo global por
Context interno do servidor, inclusive na reavaliação legado; metadata/input do
modelo não define esse Context. Um projeto chamado `defaults` continua sendo
projeto e não é confundido com o recurso global de dois segmentos.
Schedules continuam sujeitos aos grants explícitos. A integração
confiável verifica a chamada durável exata e a permissão antes de emitir evidência
Ed25519 de curta duração (60 s) sobre ação, recurso, hash do payload público,
sessão e request. Isto autentica a decisão do servidor; não transforma o modelo
em autoridade humana nem exige outra confirmação para uma decisão já permitida.
O host fixa a chave pública fora dos binds; não aceita `userApproved` ou
`--session` como prova. Plugins carregados no processo do servidor pertencem à
mesma fronteira confiável. Isolamento contra código host arbitrário no mesmo
UID requer controles do sistema operacional, não uma alegação de proteção pelo
JSON ou pela skill.

A chave privada chega ao servidor por descriptor consumido/fechado no startup,
sem arquivo ou variável contendo a chave no container. O launcher host
`positronic-policy-authority-launch.py` suporta descriptor herdado em exec local
e stdin exclusivo no startup OCI; a variável de descriptor é removida antes de
subprocessos de tools. Consumo é vinculado ao PID do lançamento; um número de
descriptor herdado do ambiente inicial não pode consumir stdin de outro processo.
A implantação precisa preservar essa fronteira e entregar
a autoridade somente ao servidor. Sem configuração explícita, administração
retorna `policy-unavailable`; não há bootstrap mutante com o token comum.
A CLI aceita o envelope exato emitido pela integração confiável e não contém
assinador. `delivery: cli` prepara esse envelope na tool autorizada, sem escrever.
Não há novo servidor/daemon ou endpoint HTTP administrativo.

O backend permite rede, plataforma, gate e limites de manutenção; VCS permite
limites e seleção de perfil provisionado no host (`checkProfiles`) ou `none`.
Executáveis, dependências, credenciais, destinos, refs, roots, estado, token e
permissões administrativas não são campos de escrita. O host valida perfis sem
executar código do projeto; o dry-run valida o hook do commit em sandbox.
`none` recusa hooks configurados/pre-push incompatíveis, sem desligar FF/CAS,
integridade e contenção. Policies antigas continuam válidas. Defaults alimentam
projetos derivados e campos omitidos em receitas estáticas; `projectOverrides`
acrescenta deltas apenas aos projetos derivados. `reset` remove o campo para
herdar alterações futuras. `operations.image` da cápsula tem precedência para
seus campos; a tool indica a origem e recusa criar override host oculto nesse
nível. Dockerfile/contexto são alterados pelo fluxo de configuração de projeto.

Cada escrita usa lock `flock` entre processos, revisão HMAC do arquivo privado,
validação do candidato, backup 0600 e rename+fsync no mesmo filesystem. A revisão
não revela hash de conteúdo secreto. Recibo durável é admitido antes do rename;
contém escopo, sessão, hash do payload público, revisões, campos alterados e timestamps,
sem policy integral. Mesmo request/payload retorna o recibo; conflito recusa.
São mantidos até 128 pedidos/backups por diretório administrativo; ao atingir
o limite, novas admissões retornam `capacity`. Arquivamento exige manutenção
host explícita e preservação do horizonte de idempotência; não há limpeza
silenciosa de recibos. A consulta recupera queda por comparação das revisões:
antes da escrita → rejeitado; depois da escrita/recarga verificada → aplicado;
alteração posterior ou reload falho → recuperação pendente. Nunca reaplica uma
escrita. Rollback referencia backup interno da mesma sessão/escopo e exige que
a revisão atual ainda seja a revisão posterior daquele pedido.

Recarga usa os callbacks existentes e invalida descoberta após aplicação;
nenhuma atualização dispara build/push/promoção. Jobs em curso conservam o
snapshot; antes do próximo comando externo a concessão/fingerprint vigente é
revalidada e divergência bloqueia novos efeitos, sem interromper retroativamente
um comando já iniciado. Um recibo aplicado é evidência histórica; valores atuais
vêm de nova consulta.

Diagnósticos retêm no máximo 32 KiB de stderr em memória por comando e expõem
somente razões constantes classificadas, fase, exit, contagem e truncamento;
saída desconhecida é `unclassified`. Texto bruto, valores capturados e URLs não
são persistidos ou publicados. O classificador interpreta saída não confiável,
não prova a causa de qualquer build nem autoriza alterar policy. Receitas
públicas e snapshots incluem apenas campos seguros e fingerprint dessa projeção;
o fingerprint privado do grant continua sendo usado para revalidação e não é
publicado por esse contrato. Recibos antigos sem snapshot/diagnóstico mantêm a
ausência explícita, sem fabricar campos.

VCS identifica etapas de validação e retorna hook ausente como `checks-failed`,
`hook-missing` e path relativo validado. Dry-runs agora admitem recibos duráveis,
com `operation: dry-run`, preservando OIDs/refs e limpando snapshots temporários;
status usa a mesma fórmula de ID host, sem confundir dry-run com publicação.
Falhas admitidas indicam `admitted: true`, preservando recuperação mesmo quando
o código também existe em recusas anteriores à admissão. Repetição exata consulta
o resultado, mudança de payload ou tipo da operação
conflita, e reconciliação de dry-run é recusada. Recibos contam no limite VCS
existente; após restart, validação interrompida falha e não é reexecutada.

### Diagnóstico de requisitos VCS — plano 2026-11-12

O incremento descrito no [plano de diagnóstico VCS](../plans/closed/POSITRONIC_CAPABILITY_VCS_DIAGNOSTICS_WORKFLOW_PLAN.md)
mantém a ponte host e adiciona uma leitura `vcs_preflight` tipada, sem efeitos:
não executa hooks, consulta rede, reserva refs, instala ferramentas nem altera
policy. Ela observa o hook no commit alvo e dependências/runtime no host, com
resultado `ready|blocked|unknown`; `ready` significa apenas requisitos
observados disponíveis, nunca checks executados ou publicação garantida.

Os diagnósticos de execução mantêm `checks-failed` e reasons compatíveis, com
detalhe opcional limitado a requisito/categoria, causa enumerada e path relativo
seguro. Os mesmos validadores/classificadores devem servir preflight e execução.
Resposta incompleta é `unknown`, nunca `ready`. Campos novos são opcionais:
executor antigo e recibos sem esses campos permanecem explicitamente sem
diagnóstico adicional. A nova leitura usa autorização VCS existente por
projeto/repositório/ref; não cria namespace administrativo nem concede escrita.
ADR 0055 continua substituindo apenas o acesso geral ao Docker; VCS permanece
host-mediated.


A entrega automática em OCI pertence ao mesmo executor, com configuração host
opcional de container e chave privada no bundle administrativo. A chave pública
também deve ficar nesse bundle privado, nunca em projeto gravável pelo agente.
O executor aceita somente container no UID esperado, stdin aberto sem TTY,
flag de consumo por fd 0 e imagem com contrato `ed25519-fd-v1`. Imagens antigas
não recebem chave. Intent de entrega por ID/StartedAt é fsyncado antes do frame;
nenhuma operação da ponte permite pedir a chave ou escolher outro container.
A aplicação consome o frame no entrypoint compilado antes de plugins/prompts;
fecha stdin e conserva a chave apenas no processo confiável. O executor observa
novos boots e faz a entrega correspondente. Após queda incerta no mesmo boot,
não retransmite credencial: inspecionar o ledger e reiniciar o core ocioso pelo
fluxo de implantação. Intent não comprova consumo; health e tool autenticada
qualificam a entrega. Não se adiciona daemon nem MCP administrativo.

## Referências de saídas de build — issue 0033 (2026-11-09)

Bill solicitou executar o [plano 0033](../plans/closed/POSITRONIC_ISSUE_0033_EXECUTOR_BUILT_IMAGE_REFERENCES_PLAN.md).
O grant de build passa a permitir nomear apenas a própria saída admitida no
namespace `docker.io/positronic-build/<hash-canônico>:<job>`. Não permite retag
arbitrário nem nome escolhido pelo modelo. O intent precede o build, tags
preexistentes não são sobrescritas deliberadamente e retries nunca reconstroem
saída incerta. Escritas continuam restritas ao executor; nenhum poder Engine é
acrescentado ao agente.

`imageId` preserva o valor do iidfile/Engine (que pode ser o manifesto no store
containerd atual); `configDigest` e `manifestDigest` têm campos próprios.
Sucesso novo exige metadata e descriptor single-platform coerentes, inspeção
do nome e de `nome@manifesto`. Driver suportado: `docker`, builder `default`,
store containerd com descriptor/config digest observáveis. Ausência de suporte
ou identidade inconsistente impede conclusão/autorização; saídas parciais
continuam nos recibos. Campos antigos/scan-only não recebem digest inventado.

`localBases` na receita ou `operations.image.localBases` do projeto registrado
seleciona até 16 jobs produtores concluídos do mesmo projeto canônico. Congela
identidade, plataforma e scan/SBOM/gate; revalida antes do build. Gate produtor
precisa conter todas as severidades exigidas pelo consumidor. Zero findings
report-only não vira aprovação de gate bloqueante. Bases declaradas ausentes
ou divergentes geram `base-unavailable` e referência autorizada; Engine/driver
inacessível ou incompatível tem classificação própria. Resolução de Dockerfile
é deliberadamente restrita conforme §7 do plano, sem frontend externo, fontes
dinâmicas, ADD, ONBUILD ou mounts de RUN. `network: none` continua limitado a
RUN; não declara ausência de egress da resolução/frontend/cache.

Admissões, autorizações e remoções são serializadas. Remoção preserva proteções
do gestor e dependências admitidas/ativas, retira somente a tag própria
verificada (legado mantém rm por ID sem force), persiste intent/resultado e
separa referência retirada de conteúdo remanescente. Recuperação de intent
pendente/incerto só observa; não repete rm. Recibos históricos não impõem lease
eterno. Não há prune, force, push de imagem, migração de HOME ou promoção MCP
implícita. A inspeção de identidade não implementa o harness de runtime 0030.

O backend assinado da 0032 administra `localBases` somente no escopo do projeto,
com revisão e recuperação existentes. Não aceita esse campo em defaults globais;
configuração do projeto tem precedência sobre override host. ONBUILD herdado
de base local é recusado pela projeção booleana, sem publicar seu conteúdo.
