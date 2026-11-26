# ADR 0057 — Execução nativa do agente Positronic

- **Status:** Accepted. Refatoração, qualificação e transição pendentes.
- **Data:** 2026-11-17.
- **Decisor:** Bill Kopp, único owner e decisor.
- **Escopo:** runtime e instalação do agente Positronic em máquina local ou VPS.
- **Relacionadas:** [0003](./0003-server-mode.md), [0004-ter](./0004-ter-mcp-local-broker.md), [0046](./0046-mcp-execution-ownership.md), [0053](./0053-trusted-vps-mcp-policy.md), [0054](./0054-oci-mcp-executor.md), [0055](./0055-trusted-host-docker-access.md), [0058](./0058-v2-background-shell.md).
- **Análise:** [avaliação do runtime nativo](../reports/POSITRONIC_NATIVE_RUNTIME_REASSESSMENT_2026-11-17.md).

## Contexto

A implantação Docker introduziu componentes de empacotamento, mounts, rede,
supervisão e integração com o host. Há problemas funcionais abertos e OOMs
observados. A causa do crescimento de memória permanece em investigação.
O monorepo já contém build, instalador, serviço e launcher nativos que servem
como ponto de partida. A avaliação anterior recomendou um piloto comparativo.
Bill decidiu em 17/11/2026 adotar a execução nativa como direção do agente.

## Decisão

O Positronic será instalado e executado diretamente no sistema operacional da
máquina local ou VPS, sem exigir container Docker para seu processo. O
executável compilado, seus assets, configuração e dependências serão
distribuídos e supervisionados por mecanismos apropriados ao host. No Linux,
o serviço systemd existente é ponto de partida para a execução persistente.
A TUI deve poder ser iniciada diretamente no host e conectar-se à autoridade
configurada. O suporte a outros sistemas e arquiteturas depende de
implementação e qualificação específicas.

`opencode serve` permanece a autoridade de sessões e do inventário. O estado
persistente, projetos, identidade, histórico, configuração, referências de
credenciais e contratos das capabilities devem ser preservados na transição.
O serviço deve iniciar no boot quando configurado e permitir diagnóstico,
atualização e recuperação compatíveis com a instalação escolhida.

A decisão substitui o uso de OCI/Compose como arquitetura alvo do **agente**
nas ADRs anteriores, incluindo as exigências específicas de imagem, binds,
socket no container e controller Compose. Os contratos compartilhados de
sessão, permissões, ownership, integridade, segurança e recuperação continuam
aplicáveis. As implementações OCI e os registros históricos permanecem
disponíveis enquanto houver consumidores ou necessidade de transição.

Os servidores MCP continuam Dockerizados e gerenciados conforme 0004-ter,
0046 e 0053. A autorização existente para o agente administrar o Docker Engine
do host permanece sob 0055. Preservam-se os contratos tipados de VCS, policy,
manutenção, recibos e credenciais da 0054 enquanto forem usados. A refatoração
deve identificar seus consumidores e qualificar sua integração nativa antes
de alterar ou remover a ponte. Acesso direto não cria recibos gerenciados.
Percival mantém sua própria arquitetura e infraestrutura Docker.

A infraestrutura como código existente continua atendendo Percival e MCPs.
A estratégia IaC específica do Positronic será revista após a refatoração do
agente. Esta decisão não altera nem implanta infraestrutura.

## Transição e consequências

O alvo nativo reduz as fronteiras de container do agente e dá ao processo as
permissões do usuário de serviço no host. Limites de recursos, proteção de
credenciais, configuração do Engine e exposição de rede devem ser definidos
e qualificados no ambiente escolhido. Servidores MCP continuam sujeitos aos
seus próprios controles e não recebem o socket por decorrência desta decisão.

A migração deve partir de uma release nativa identificável e testar instalação,
boot, TUI, sessões V1/V2, memória, projetos, journal, tools, MCPs e recuperação.
Deve preservar uma autoridade por HOME, reconciliar trabalho em andamento,
criar backup consistente e ensaiar retorno compatível com o estado escrito
após o corte. Os planos funcionais e de memória continuam relevantes para o
código compartilhado. A decisão não comprova desempenho ou resolução de OOM.

A instalação Docker existente continua sendo o estado operacional até uma
transição efetiva. Esta ADR autoriza a direção arquitetural e as alterações
documentais solicitadas. Build, instalação, restart, migração do HOME,
remoção de componentes e mutações da infraestrutura dependem do escopo
autorizado para sua execução.

## Alternativas consideradas

- Manter o agente permanentemente em Docker. Rejeitado como direção principal
  por Bill após a avaliação da complexidade operacional e dos problemas atuais.
- Executar agente e MCPs nativamente. Não adotado. O modelo Docker dos MCPs
  continua vigente.
- Executar um piloto comparativo antes de decidir a direção. A avaliação
  recomendou esse passo. A decisão de Bill estabelece o alvo nativo agora,
  mantendo testes como verificação técnica da implementação.

## Integração Docker no Linux

No perfil `docker`, o instalador aceita `--docker-host unix:///…` e
`--docker-engine <ID>`. Também pode resolver `--docker-context` durante a
instalação. O deployment grava o endpoint e o ID, e o servidor nativo usa
`DOCKER_HOST` e `POSITRONIC_MCP_DOCKER_BACKEND=direct`. O wrapper rejeita
endpoint, contexto, TLS e backend conflitantes. O perfil `standalone`
dispensa a CLI e o Engine e recusa HOME com estado de MCP Docker.

O reconciliador supervisionado reaproveita as operações do lifecycle via
HTTPS de loopback depois do health HTTP. Ele faz até três tentativas por
servidor e Location dentro de 40 segundos. `positronic mcp-readiness`
observa o estado das Locations configuradas. O health HTTP continua
disponível em caso de falha persistente de um MCP.

Para a ponte tipada, configurar `--executor-socket` e
`--executor-token-file` com os caminhos privados do executor existente.
No serviço do executor, passar o comando absoluto existente à ação
`executor` do wrapper nativo, com o mesmo `native.json` e os arquivos
de policy do executor. O wrapper valida o Engine e aplica os caminhos
de socket e token configurados. Os jobs de imagem mantêm o builder
`default` com driver `docker` e as validações da ponte existente.

`--policy-authority-key` é opcional e aceita a chave Ed25519 privada
do host fora do HOME Positronic e dos projetos. O executável do servidor
recebe a chave por descritor. O launcher de TUI e a CLI não recebem esse
descritor. Um shell do agente com o mesmo UID pode ler um arquivo privado
desse UID por outros meios. A entrega por descritor limita a propagação
durante o lançamento. Processos da mesma conta compartilham as permissões
do UID.
A autorização de Docker direto continua sob a [ADR 0055](./0055-trusted-host-docker-access.md).
