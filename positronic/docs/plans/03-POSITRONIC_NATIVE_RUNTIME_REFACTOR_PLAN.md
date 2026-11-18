# Plano de refatoração do runtime nativo do Positronic

**Versão 0.1 · 17/11/2026 · Planejado.** Bill Kopp decidiu adotar o agente
nativo em máquina local ou VPS. Este plano detalha a implementação e a
transição da instalação no âmbito de F5.0. A análise usa o checkout
`b9bcf88bd137b3b000145e7aa66c559cf3fcaa28` e os registros operacionais do
repositório. A identidade da instalação corrente será verificada no início
da execução. [ADR 0057](../decisions/0057-native-agent-runtime.md) ·
[Relatório de reavaliação](../reports/POSITRONIC_NATIVE_RUNTIME_REASSESSMENT_2026-11-17.md) ·
[F5.0 — Release e operação nativa](./04-POSITRONIC_F5_0_EXECUTION_PLAN.md)

## Objetivo e escopo

Instalar um release verificável no Linux e executar `opencode serve` sob
systemd e a TUI diretamente no host. O launcher habitual `positronic` conecta
a TUI à autoridade configurada, que continua responsável pelas sessões, pelo
inventário e pelas capacidades persistentes quando o terminal fecha. Usar
Linux x64 com systemd como primeiro alvo de qualificação, pois esse é o
artefato produzido pelo build atual. Suporte a arm64, outras plataformas e
distribuição geral pertencem a F5.0. [ADR 0003](../decisions/0003-server-mode.md) ·
[Build nativo](../../scripts/positronic-native-build.py)

Preservar contratos de sessão V1/V2, APIs, persistência, permissões e
capabilities. MCPs gerenciados e Percival continuam em Docker. A ponte host
continua atendendo VCS, policy e manutenção tipada durante a qualificação.
O Docker do agente fica disponível para a instalação atual e para o retorno
ensaiado. A revisão da IaC do agente vem após a refatoração. Esta versão do
plano registra o trabalho proposto. Build, instalação, corte e mudanças de
infraestrutura seguem as autorizações operacionais que os abrangem.
[ADR 0054](../decisions/0054-oci-mcp-executor.md) ·
[ADR 0055](../decisions/0055-trusted-host-docker-access.md) ·
[ADR 0057](../decisions/0057-native-agent-runtime.md)

## Pontos de partida no código

| Camada | Implementação atual e ajuste previsto |
| --- | --- |
| Release | O [build nativo](../../scripts/positronic-native-build.py) usa Bun 1.4.2, chama o [build incorporado](../../../packages/opencode/script/build.ts), escolhe o binário Linux x64 e empacota assets, configuração, wrapper e unit. O release registra commit e hash do binário. A entrega deve verificar também a integridade do restante do pacote e a compatibilidade com o host-alvo. |
| Instalação | O [instalador](../../scripts/positronic-native-install.py) pressupõe HOME privado e configuração existentes, fixa porta 4096 e deriva o Engine do contexto Docker corrente. Copia o release e pode gravar a credencial antes de concluir as verificações. Precisa de bootstrap e upgrade recuperáveis, com preflight antes da ativação. |
| Execução e TUI | O [wrapper](../../scripts/positronic-serve-native.py) fixa XDG sob o HOME do Positronic e exige Engine antes do listen. O health aceita uma versão saudável na porta configurada sem compará-la ao release esperado. A [unit](../../systemd/positronic-broker-native.service) já oferece restart limitado e recovery MCP. `serve` já protege o HOME com [lock e recuperação de runs](../../../packages/opencode/src/cli/cmd/serve.ts). |
| Bootstrap | O [entrypoint OCI](../../runtime/entrypoint.ts) valida assets e configuração e faz seed sem sobrescrever dados existentes. Usar esse comportamento como referência para identidade, configuração e skills na instalação limpa. |
| MCP e ponte host | O [backend MCP](../../../packages/positronic-mcp-docker/src/bridge.ts) pode delegar operações Docker à ponte quando o socket dela está configurado. A seleção direta explícita exige `DOCKER_HOST` Unix e ausência de `DOCKER_CONTEXT`. O [reconciliador OCI](../../runtime/mcp-reconcile.ts) prepara Locations ativadas antes do uso. A prontidão no boot e a [descoberta de recursos tipados](../../../packages/opencode/src/positronic/runtime/access.ts) precisam de cobertura nativa. |

## Sequência de execução

### 1. Identificar implantação e baseline

- [ ] Antes de qualquer transição, identificar a instalação efetiva, sua autoridade e Engine, os caminhos e permissões de HOME/projetos/configuração, estado persistente e componentes necessários ao retorno. Reutilizar registros anteriores e verificar apenas o que pode ter mudado. Preparar HOME e recursos isolados para desenvolvimento e testes.
- [ ] Reusar o baseline funcional e as correções do Plano 1. A infraestrutura
  do release nativo pode avançar em paralelo às correções compartilhadas.
  Consolidar E0–E6 na candidata funcional em fixture. Disponibilizar um processo nativo reproduzível para o Plano 2; a qualificação final e o corte dependem dos resultados de memória. Reusar evidências para o mesmo artefato e ambiente e verificar os fluxos dependentes do HOME operacional no momento apropriado.
  [Plano 1 — Estabilização das issues 0037–0040](./01-POSITRONIC_ISSUES_0037_0040_STABILIZATION_PLAN.md)

### 2. Produzir o release e tornar a instalação recuperável

- [ ] Usar `positronic-native-build.py` com o Bun fixado pelo script, lockfile
  do monorepo e diretório de saída novo fora do checkout. Para qualificação,
  partir de fontes commitadas e limpas. Registrar commit, árvore, versão,
  arquitetura, Bun, dependências do host e hashes do binário e dos artefatos
  instalados. Validar versão, carregamento das bibliotecas nativas usadas
  pela TUI e pela busca, e disponibilidade de Git e das ferramentas exigidas
  pelo perfil. Verificar a configuração efetiva do canal de release, pois
  o build nativo ainda usa `OPENCODE_CHANNEL=positronic-oci`.
- [ ] Evoluir `positronic-native-install.py` para validar pacote, paths,
  configuração, UID, permissões, autoridade, porta e requisitos do perfil
  antes de ativar a release. Preparar arquivos de configuração, launcher,
  CLI e unit em staging. Usar troca atômica da referência do release quando
  possível e restaurar o conjunto anterior se a ativação falhar parcialmente.
  Serializar instalações concorrentes e verificar estado e backup antes de
  retomar uma instalação interrompida. Preservar a instalação e a política
  de boot anteriores no backup.
- [ ] Semear identidade, templates, skills e configuração inicial de forma
  idempotente em HOME vazio. Em upgrade, preservar arquivos personalizados,
  Journal OKF já configurado, credenciais e referências existentes. Manter
  valores efetivos em uma configuração por instalação, com defaults
  documentados e overrides explícitos. Atualizar skills instaladas pelo
  fluxo de preview/diff, hash esperado e backup quando aplicável.
  [Plano da skill Docker/MCP](./06-POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md)

### 3. Consolidar servidor, supervisão e launcher

- [ ] Adaptar `positronic-serve-native.py` e a unit existente ao release
  nativo. Servir em loopback autenticado por padrão, com porta e paths
  configurados, credencial privada e `serve.lock` como autoridade por HOME.
  Fazer o health identificar a versão esperada e confirmar, na qualificação,
  o processo da unit e o HOME efetivo. Expor no diagnóstico do launcher a
  diferença entre conexão recusada, timeout, erro de autenticação/TLS, versão divergente e erro de configuração, com exit code não zero, sem traceback cru, credenciais ou restart implícito. Preservar o `--dir` padrão, paths relativos ao chamador,
  flags e exit codes, sem iniciar outro servidor no attach.
  [ADR 0051 — Identidade do processo no lock](../decisions/0051-file-lock-process-identity.md)
- [ ] Validar boot sem login para a configuração de serviço escolhida,
  parada graciosa, recuperação após saída inesperada e rotina de restart
  limitada. Diferenciar falhas transitórias de preflight, como Engine em
  inicialização quando requerido, de conflitos de identidade/configuração.
  Testar em fixture saída inesperada, stop deliberado, porta ocupada e HOME já possuído; comprovar que recovery não reexecuta inputs, provider ou tools incertos. Usar os logs
  do serviço para diagnóstico, com configuração e credenciais protegidas.
- [ ] Qualificar o serviço com o UID e o ambiente de boot reais. O processo
  nativo herda o acesso desse usuário aos arquivos, rede e credenciais.
  Verificar acessos aos projetos e aos arquivos de secrets referenciados,
  permissões efetivas e limites de CPU/memória/swap adequados ao alvo. Fixar
  os limites a partir da carga medida e cobrir subprocessos e a desconexão
  da TUI. Exposição e attach remoto seguem os requisitos de F5.0.

### 4. Integrar MCP Docker e ponte host

- [ ] Para instalações com MCPs Docker, fixar o endpoint Unix e a identidade
  esperada do Engine na configuração do deployment. Verificar CLI, acesso
  do UID, backend e Engine efetivos para o agente, o reconciliador e o
  executor. Usar o mesmo Engine e o builder previsto para jobs que o exigem.
  Rejeitar contexto/TLS conflitantes ou daemon divergente sem alterar o
  contexto global. Preservar as permissões do socket e manter os MCPs sem
  acesso a ele. [ADR 0046](../decisions/0046-mcp-execution-ownership.md) ·
  [ADR 0055](../decisions/0055-trusted-host-docker-access.md)
- [ ] Qualificar um HOME limpo sem MCPs Docker nem registros de execução
  pendentes em host sem CLI/Engine, com build, instalação, health, TUI e
  sessão funcionando pelo caminho nativo. Retirar o preflight Docker
  incondicional desse caminho. Em instalação que depende de Docker,
  diagnosticar Engine indisponível e conservar a proteção contra ownership
  ambíguo ou cleanup pendente. A prontidão do servidor e a prontidão MCP
  devem ser observáveis individualmente.
- [ ] Preservar imagens e autorizações, inventário, perfis, secrets por
  referência, volumes, grants e escopos Global/Local. Levar a reconciliação
  de boot ao serviço ou a um auxiliar nativo supervisionado, reaproveitando
  o fluxo de lifecycle existente. Testar readiness antes do primeiro attach, handshake e chamada segura por Location, reconnect limitado e falha persistente em fixtures isoladas; medir recursos durante falha e após reconexão e distinguir falha de provider, servidor MCP e consumo de memória. Leituras de status e eventos preservam o caráter observacional.
  Recovery valida Engine, CID, owner e Location. Preservar registros de
  ownership vivo ou ambíguo. [F6.0 — Catálogo MCP](./05-POSITRONIC_F6_0_EXECUTION_PLAN.md)
- [ ] Qualificar primeiro o executor host existente com o processo nativo,
  usando socket/token privados e seleção explícita do backend Docker.
  Mapear contratos e consumidores de `runtime_capabilities`, tools e CLI
  de VCS, `runtime_policy_*` e manutenção de imagens, incluindo grants,
  revisões, credenciais, jobs e recibos. Exercitar filtragem efetiva nos
  runners aplicáveis e recuperação pelo pedido original após perda de
  resposta. Distinguir operação direta do Docker de build, scan/SBOM,
  autorização e promoção gerenciados. Avaliar substituição da ponte somente
  após paridade comprovada. Revisar a oferta de tools específicas do
  controller OCI no nativo e manter recuperáveis pedidos já registrados.
  [Contrato da ponte](../decisions/0054-oci-mcp-executor.md) ·
  [Lacunas VCS](#41-lacunas-de-diagnóstico-e-publicação-vcs)

### 4.1 Lacunas de diagnóstico e publicação VCS

- [ ] Reutilizar o [registro VCS](./closed/POSITRONIC_CAPABILITY_VCS_DIAGNOSTICS_WORKFLOW_PLAN.md) e testar somente os caminhos da ponte alterados ou ainda sem cobertura, incluindo diagnóstico e reconciliação de pedido incerto. Preservar grants e credenciais; não publicar sem solicitação.

### 5. Qualificar a candidata e preparar retorno

- [ ] Testar instalação limpa e upgrade com estado existente, launcher, serviço, TUI e os fluxos afetados de sessão, projetos e MCP. Reutilizar resultados válidos dos Planos 1 e 2 e testes existentes; ampliar apenas diante de uma falha ou risco concreto.
- [ ] Verificar recuperação do serviço e ausência de replay automático de operações incertas. Testar falha de instalação e retorno em fixture quando os caminhos forem alterados. Antes de transição real, preservar release e configuração anterior e preparar backup consistente do estado afetado, incluindo SQLite/WAL. Se o estado escrito pela candidata não for compatível com a release anterior, definir como restaurar e quais escritas seriam perdidas.

### 6. Executar a transição autorizada e documentar operação

- [ ] Identificar a release de retorno, configuração e janela de mudança.
  Reconciliar V1 e V2, entradas pendentes, jobs, leases, pedidos do controller
  e barreiras. Parar a autoridade OCI e seus auxiliares que escrevem no HOME
  ou reconciliam MCPs para ela. Manter o executor necessário aos contratos
  tipados. Confirmar liberação do HOME e dos recursos do agente e fazer
  o backup consistente antes de abrir o estado com o serviço nativo.
  [Recuperação da instalação OCI, quando aplicável](../guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md)
- [ ] Ativar o release verificado, abrir uma nova TUI e conferir versão,
  unit, HOME, Engine, sessões, projetos e readiness MCP contra a baseline.
  Exercitar o fluxo representativo do operador, observar logs e recursos
  por uma janela definida e validar o boot quando configurado. Em perda
  de integridade, falha de prontidão ou regressão bloqueante, interromper
  a candidata e aplicar o retorno já ensaiado. Nunca manter duas
  autoridades escrevendo no mesmo HOME.
- [ ] Atualizar instruções de instalação, upgrade, diagnóstico e retorno
  com o procedimento qualificado. Inventariar consumidores de Compose,
  empacotamento OCI, reconciliador e controller antigos e registrar as
  condições para sua retirada. A retirada depende do fim de seus usos e
  da janela de recuperação. Usar o resultado para a revisão posterior da
  IaC do agente. [Guia do serviço nativo](../guides/native-broker.md)

## Verificação e encerramento

Reusar [testes de attach](../../tests/native-attach-test.py),
[smoke PTY/MCP](../../tests/native-attach-smoke.py),
[testes de lock](../../tests/native-lock-test.py) e
[testes de seed](../../tests/seed_test.py) conforme o delta. O
[smoke de memória histórico](../../tests/native-smoke.py) extrai o binário
de uma imagem. Para a candidata, exercitar o mesmo contrato pelo artefato
nativo. Usar os testes existentes de [execução MCP](../../../packages/positronic-mcp-docker/test/execution.test.ts),
[backend](../../../packages/positronic-mcp-docker/test/backend.test.ts),
[lifecycle no servidor](../../../packages/opencode/test/mcp/lifecycle.test.ts)
e [isolamento por Location](../../../packages/opencode/test/mcp/location-tools-managed.test.ts).
Executar testes e `bun typecheck` nos pacotes afetados. Para mudanças em
fontes incorporadas, seguir o catálogo de patches e a ADR da família
aplicável. [Instruções do monorepo](../../../AGENTS.md)

Registrar neste plano os testes e resultados relevantes, identificando o artefato e se o resultado veio do checkout, de fixture ou da instalação. A refatoração fica tecnicamente qualificada quando a candidata passa as verificações aplicáveis de instalação, supervisão, TUI, fluxos afetados, memória e recuperação. A transição fica concluída com a
verificação do release instalado e da autoridade nativa após o corte. F5.0,
F6.0 e as issues mantêm seus próprios critérios de fechamento.
