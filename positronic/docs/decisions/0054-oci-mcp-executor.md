# ADR 0054 — Executor MCP restrito para o agente OCI

- Data: 2026-11-05.
- Status: Accepted para implementação e qualificação local.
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
