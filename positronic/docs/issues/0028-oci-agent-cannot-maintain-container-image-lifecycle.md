# Issue 0028 — Agente OCI não consegue executar a manutenção completa do ciclo de vida de imagens e containers

| Campo | Valor |
| --- | --- |
| Status | **Aberta** — causa diagnosticada; solução ainda não implementada |
| Severidade | **Alta** — bloqueia entregas de manutenção que exigem construir, validar e substituir imagens, embora os MCPs existentes continuem funcionando |
| Owner e decisor | Bill Kopp |
| Aberta em | 2026-11-05, por solicitação explícita de Bill |
| Origem | Execução do plano funcional Weather WX-RF, seguida de investigação da indisponibilidade de `docker` no shell do agente |
| Sessão | `ses_e52853f37ffe18h55wRGkHm3qr` |
| Componentes | Runtime OCI do agente, executor no host, integração Docker/MCP e fluxo de manutenção dos projetos |
| Relações | [ADR 0054](../decisions/0054-oci-mcp-executor.md), [migração nativo→Docker](../../../docs/plans/2026-11-04-native-to-docker-migration-plan.md), [contrato do runtime OCI](../docker-runtime.md) |
| Trabalho bloqueado | [Weather WX-RF — plano](../../../../percival-weather-mcp/docs/plans/2026-11-05-weather-functional-refactoring-plan.md), [relatório de implementação](../../../../percival-weather-mcp/docs/plans/2026-11-05-weather-functional-implementation-report.md): R7/M4 aguardam a resolução desta issue |

## Resumo

O Positronic deve conseguir realizar a manutenção autorizada do ciclo de vida
de imagens e containers como parte do trabalho nos projetos. Na implantação OCI
atual, essa capacidade está incompleta: o shell do agente não tem Docker CLI
nem conexão direta com o Engine, e a ponte disponibilizada pelo executor host
atende somente operações específicas do runtime MCP.

O acesso gerenciado ao Docker **existe e funciona**. O problema é a ausência de
um caminho suportado para as operações de manutenção necessárias, começando
pela construção de uma imagem a partir das alterações locais de um projeto.
Isso impede o agente de concluir de forma autônoma o ciclo código → imagem →
validação → atualização → rollback/limpeza autorizada.

Bill considerou essa limitação um problema importante e solicitou registrar
a issue antes de retomar o encerramento da tarefa Weather. Esta solicitação
autoriza o registro e o sequenciamento do trabalho; esta issue não representa
implementação ou alteração de permissões do runtime.

## Comportamento observado e reprodução

Durante a execução de WX-RF, o código do Weather foi refatorado e validado
localmente, mas a etapa de imagem candidata parou neste comando:

```sh
scripts/docker-build.sh percival-weather-mcp:0.10.0-ff21777-candidate-wxrf-20261105
```

Executado em `/home/bill/Projects/percival-weather-mcp`, no shell fornecido pelo
agente OCI, o resultado foi:

```text
docker-build: docker is not available on PATH
```

**Exit code: 1.** O [script de build](../../../../percival-weather-mcp/scripts/docker-build.sh#L36)
termina no teste `command -v docker`, antes de tentar falar com o Engine ou
executar qualquer instrução do Dockerfile do Weather. Nenhuma imagem candidata
foi construída por essa tentativa.

### Evidências da investigação

| Verificação | Resultado observado |
| --- | --- |
| Hostname do ambiente do agente | `positronic-agent-server` |
| `PATH` do shell | `/opt/positronic/bin:/usr/local/bin:/usr/bin:/bin` |
| `command -v docker` / `type -a docker` | Comando não encontrado |
| `/usr/bin/docker`, `/usr/local/bin/docker`, `/opt/positronic/bin/docker` | `ENOENT` |
| `/var/run/docker.sock`, `/run/docker.sock` | `ENOENT`; o Engine socket não está montado |
| `/run/positronic-executor/executor.sock` | Socket existente, UID/GID 1000:1000, modo 0600, acessível ao processo |
| Configuração da ponte | `POSITRONIC_MCP_EXECUTOR_SOCKET=/run/positronic-executor/executor.sock`; token referenciado por arquivo, sem exposição de seu conteúdo |
| Inspeção autenticada pela operação `image` da ponte | Sucesso para os IDs do Positronic e do Weather; confirma acesso efetivo do executor ao Engine |
| Chamada MCP `weather_get_status` | Sucesso; versão 0.9.0 |

A inspeção somente de leitura usou o cliente público de
[`bridge.ts`](../../../packages/positronic-mcp-docker/src/bridge.ts), operação
`image`, com estas identidades fixadas:

- Positronic: `sha256:fa4c69797ff0fbfe6b4516ecae3de41823c7a6ed74c6bf0af205f944311cf760`.
- Weather: `sha256:680872039a8f530f7feb53610478087c5271d5a5aec451c1f668f799e0e8a0ee`.

O executor respondeu com o mesmo `Id` solicitado em ambos os casos. Isso
descarta indisponibilidade geral do Engine como explicação para esta falha.
Não foi necessário conceder acesso adicional nem executar uma mutação Docker.

### Identidade do runtime observado

- `positronic --version`: `0.1.0-dev.89a09675190e.dirty.371d790c8d88`.
- SHA-256 de `/opt/positronic/bin/positronic-mcp-executor`:
  `bee999e2abffdb894f22df0b78d6cd6573cf6e9f15d75ec7ea134bcfe87545ce`,
  coincidente com o artefato registrado na migração.
- Checkout consultado na investigação:
  `3bdd56a69dd8fedfcec2161d7e8bbe94fd959b62`, limpo naquele momento.
  O checkout é distinto da revisão da imagem; não se presume que editar fontes
  altere o processo em execução.

## Causa confirmada e lacuna de capacidade

1. O [Dockerfile do agente](../../Dockerfile) não instala Docker CLI no runtime.
   O [contrato OCI](../docker-runtime.md#L109) registra explicitamente que o
   core não contém essa CLI e não recebe socket/API do Engine.
2. A [ADR 0054](../decisions/0054-oci-mcp-executor.md#L9) separa o agente do
   Engine: somente o executor host acessa Docker, por protocolo autenticado
   restrito, sem API de shell nem proxy genérico de argv Docker.
3. O dispatcher de [`executor.ts`](../../../packages/positronic-mcp-docker/src/executor.ts)
   implementa `image`, `images`, `legacy`, `pull`, `recover`, `acquire`,
   `observe`, `close` e `attach`. Não oferece build, scan ou um caminho
   equivalente para completar a manutenção de imagens a partir do worktree.
4. `acquire` exige correspondência com o perfil salvo e a policy externa de
   comandos do host. Autorizar uma imagem no inventário não concede, por si
   só, execução de um novo comando fora dessa policy.

Portanto, a mensagem sobre `PATH` é o sintoma imediato de uma decisão de
arquitetura/empacotamento, não evidência de um diretório omitido do PATH, erro
de grupo do socket ou falha no Dockerfile do Weather. Instalar somente a CLI
também não supriria a conexão autorizada com o Engine.

A migração qualificou o funcionamento dos MCPs existentes pelo executor,
mas esse resultado não demonstra preservação da capacidade mais ampla de
manutenção de containers exigida pelos projetos. A solução precisa rever
essa fronteira com o requisito operacional de Bill, sem limitar o problema
à disponibilização de um executável chamado `docker`.

## Impacto

- **Bloqueio concreto:** Weather 0.10.0 tem correções e 319 testes aprovados
  em cada uma das versões Python 3.10/3.11/3.12, mas não possui imagem
  candidata construída, escaneada e validada pelo agente conectado. As 12
  issues funcionais continuam abertas para aceite da imagem.
- **Impacto transversal:** outros projetos com scripts que pressupõem Docker
  no ambiente do agente podem sofrer o mesmo bloqueio. Essa abrangência é
  inferida da arquitetura; não foi reproduzida em todos os repositórios.
- **Atualizações incompletas:** além do build, é necessário definir como a
  execução da imagem nova passa pela policy host, validação, promoção,
  rollback e remoção seletiva autorizada.
- **Diagnóstico impreciso:** dizer apenas “Docker indisponível” encobre o fato
  de que o Engine funciona pela ponte e de que falta uma capacidade operacional.

## Resultado esperado e critérios de resolução

O agente OCI deve conseguir concluir o ciclo autorizado de manutenção sem
depender de o operador executar manualmente cada comando acessível apenas
no host. O desenho técnico da solução permanece em aberto.

- [ ] Definir e implementar o caminho suportado entre agente OCI e host para
  construção de imagens de projetos, com contexto/worktree, versão, revisão,
  logs, códigos de saída e identidade imutável verificáveis.
- [ ] Disponibilizar as operações necessárias ao ciclo de manutenção:
  inspeção, build, scan/SBOM conforme o projeto, validação funcional, atualização
  de imagem, start/stop/restart quando aplicáveis, rollback e limpeza seletiva
  autorizada. Distinguir o que já existe no gestor do que precisa ser acrescentado.
- [ ] Integrar esse caminho às autorizações e policies efetivas, de modo que
  uma imagem construída e autorizada possa ser testada e promovida pelo
  gestor dono, sem edição manual de registry/policy/audit pelo agente.
- [ ] Preservar ownership, credenciais, dados, isolamento entre gestores e os
  controles vigentes para operações destrutivas ou expansão de privilégios.
  A revisão da fronteira deve ficar explícita na ADR e documentação pertinentes.
- [ ] Expor diagnóstico acionável para capacidade ausente, Engine inacessível
  e operação não autorizada; ausência de CLI não deve ser confundida com
  indisponibilidade geral do Engine.
- [ ] Demonstrar o fluxo a partir do agente realmente executando na imagem
  implantada, com regressões pertinentes e manutenção das conexões MCP.
  Evidência apenas do host ou de testes locais de código não basta.
- [ ] Revalidar o caso bloqueado Weather: build canônico da fonte candidata,
  scan, conexão da imagem pelo Positronic, chamada funcional, rollback
  disponível e decisão de promoção/limpeza conforme o plano WX-RF.

## Sequência acordada e estado do trabalho

1. Resolver esta issue no Positronic e verificar a capacidade operacional no
   runtime implantado.
2. Retomar R7/M4 de WX-RF e finalizar a tarefa Weather com evidência da imagem
   efetivamente testada.

Bill é o único decisor. Não há prazo ou implementação escolhidos neste
registro. A investigação foi somente de leitura; nenhum serviço, mount,
permissão, policy ou pin foi alterado. O registro desta issue mantém a tarefa
Weather bloqueada, sem declará-la concluída em produção.
