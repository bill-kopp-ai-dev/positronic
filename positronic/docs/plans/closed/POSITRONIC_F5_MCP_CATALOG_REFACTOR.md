# Plano F5 — Refatoração do MCP Docker para Docker MCP Catalog e Gateway

- **Status:** arquivado em 2026-10-01; substituído pelo [plano da capability MCP](./closed/POSITRONIC_CAPABILITY_MCP_PLAN.md) e pela [ADR 0004-ter](../decisions/0004-ter-mcp-local-broker.md)
- **Fase:** F5, após F2.1 e F4; integração com o marketplace depende de entregas F3 ainda pendentes
- **Decisão de arquitetura:** [ADR 0004-bis](../decisions/0004-bis-mcp-docker-catalog.md), que substitui o [ADR 0004](../decisions/0004-mcp-docker-direct.md)
- **Política e projetos:** [ADR 0006](../decisions/0006-permissive-default.md) e [ADR 0005](../decisions/0005-project-organization.md)

## Registro de execução — 2026-09-29

- F5.0: ADRs, templates e dependência OCI de F3 corrigidos. A [matriz do
  substrato](./POSITRONIC_F5_SUBSTRATE_CONTRACT.md) registra a ausência inicial
  dos plugins MCP e Desktop, seguida da instalação e verificação no host.
- F5.1/F5.2: adapter de comandos curtos, schemas e armazenamento v2,
  composição de profiles e `policy.mcp.trustedCatalogs` versionada iniciados,
  com testes por pacote. A reconciliação manual cria um profile Docker
  validado, mas a ativação v2 ainda não a aciona automaticamente.
- F5.4: CLI de leitura `mcp catalog list/show`, `mcp profile list/show/preview`
  adicionada. A ausência do plugin retorna erro tipado. Em 2026-09-30, a
  [superfície TUI MCP](./POSITRONIC_MCP_TUI_SURFACE.md) e os endpoints HTTP F5
  read-only foram implementados; `/mcp` e três aliases abrem Overview,
  Catalogs, Profiles e Legacy. O overview F2.1 mantém `manifests` e
  `containers`. Reconcile na TUI/HTTP aguarda auth administrativa no servidor.
- F5.3–F5.6: pendentes. A descoberta e a chamada agent-allowed pelo Gateway
  permanecem desabilitadas até provar ownership de tools e origem, integrar
  auditoria durável da invocação e completar a migração. O smoke real do
  substrato passou; o E2E do catálogo customizado exige o artefato OCI de F3.
- `bun scripts/generate-capabilities-docs.ts --check` ainda falha em uma
  capability preexistente de `positronic-projects/src/registry.ts` sem
  `@example` e `@adr`. A geração final depende de corrigir esse gate e de
  congelar a superfície F5.
- Após a instalação, o host foi verificado com Docker MCP v0.43.3 e Docker
  Desktop CLI v0.4.4. O adapter passou a usar `catalog list` (não `catalog ls`),
  `profile tools` somente para mutação explícita e JSON para comprovar o digest
  instalado. A CLI já lista catálogos reais e oferece leitura/inspeção e
  verificação exata do digest. Profiles e catálogo vazios usados no smoke
  foram removidos. O resultado não libera `invoke` nem a migração F5.
- Um catálogo Docker público e um profile temporário com `duckduckgo` foram
  usados para validar `profile validate`, imagem pinada, allowlist de uma tool
  e `gateway run --dry-run`; ambos os catálogos e o profile foram removidos.
  O Gateway também expôs tools internas de gerenciamento pela feature
  `dynamic-tools`, que está habilitada no host. Isso confirma que o gate F5.3
  deve filtrar essas tools na descoberta e revalidar chamadas; nenhum Gateway
  é injetado no agente por F5 nesta etapa.
- A reconciliação manual F5.1 agora cria um profile Docker imutável por hash
  de conteúdo, aplica `--disable-all` antes de cada allowlist, compara o JSON
  do profile final e grava marcador de ownership somente após sucesso. A
  auditoria é escrita antes da mutação e após o resultado; falha durante a
  criação remove o profile novo e mantém o marcador anterior. Smoke real e
  repetição idempotente passaram com `duckduckgo.search`; os artefatos de
  teste foram removidos. Injeção `activeConfigs` e gate de agente pendem F5.3.

## Estado verificado e correções necessárias

F2.1 já entrega `@positronic/mcp-docker` em `source/opencode/packages/positronic-mcp-docker/`. O pacote tem registro de manifests, `validateManifest`, broker próprio, armazenamento de ativações e `activeConfigs`. A CLI está em `source/opencode/packages/opencode/src/cli/cmd/positronic-mcp-docker.ts`; a integração com MCP upstream está em `source/opencode/packages/opencode/src/mcp/index.ts`. A rota HTTP `/experimental/positronic/mcp` e a view `/mcp` são hoje somente de leitura. O lock atual em `store.ts` usa criação de diretório, **não `flock`**.

O [plano F3](./POSITRONIC_F3_EXECUTION_PLAN.md) prevê um marketplace, pelo menos três MCPs e cinco skills, mas não especifica nem comprova a publicação de `positronic-mcp-catalog` como catálogo OCI. Os templates locais `mcp-docker-workflow` e `docker-desktop` já existem em `positronic/share/templates/global-skills/`; sua presença não prova instalação, publicação ou aprovação pelo operador. A integração F5 com um catálogo publicado precisa de uma referência OCI real, versão fixa e critério de aceitação próprios. F5.1 pode começar sem essa entrega.

As fontes Docker consultadas em 2026-09-29 indicam:

- `docker mcp` com os comandos documentados exige Docker Desktop 4.62+; a página de **Profiles** exige 4.63+ para o recurso. O plugin `docker-mcp` pode ser instalado separadamente com Docker Engine, mas o fluxo de profiles e os comandos necessários devem passar por verificação no host alvo. O Desktop CLI é opcional e deve degradar separadamente no host headless.
- O Gateway aceita `--profile <id>` e serve o cliente por `stdio`. Os perfis são mantidos na instalação Docker, e o CLI usa `docker mcp profile list`, `profile server add`, `catalog server inspect` e `profile tools <id>`. Não há evidência de suporte a `--label` no Gateway nem de uma opção que combine vários profiles em um único processo.
- O catálogo contém servidores locais e remotos. Um URI de catálogo, assinatura do catálogo ou tag `:latest` **não equivale** a um digest fixo da imagem, e servidor remoto não tem imagem local para validar. Docker assina os servidores locais que constrói; a afirmação não cobre automaticamente todos os servidores de terceiros.
- O Desktop CLI documenta `docker desktop update --check-only`, `docker desktop kubernetes status` e `reset-cluster`. `feature ls`, `update check`, `kubernetes restart`, `logs --tail`, `diagnose --no-upload` e `update --yes` não constam da referência atual. `docker desktop diagnose --upload` é uma opção explícita.

Antes da implementação, emendar o ADR 0004-bis e o ADR 0006 §5 para corrigir as promessas de label, digest, dependência do Desktop e autorização. Atualizar os dois templates de skill conforme a superfície final. Este plano registra o trabalho; não altera decisões aceitas por si só.

## Objetivo e limites

Substituir o ciclo de containers do broker F2.1 pelo Docker MCP Gateway, mantendo a seleção de servidores por projeto, a autorização de ferramentas, a migração dos manifests antigos e um registro auditável. O catálogo público fica disponível para inspeção, mas a exposição de servidores ao agente exige ativação explícita pelo operador e uma política de confiança por projeto. O suporte ao Desktop CLI é uma integração opcional com disponibilidade e permissões próprias.

Não presumir que o Gateway oferece controle individual dos containers, labels customizadas, digest pinning ou isolamento de credenciais por projeto. Cada garantia só entra no DoD quando houver mecanismo comprovado e teste correspondente; quando o Gateway não a oferecer, a ação sensível falha fechada ou recebe uma exceção explícita do operador registrada na política.

## Modelo de execução

```text
CLI / TUI / HTTP do operador ──► McpDockerService ──► docker mcp catalog/profile
                                      │
                                      ├── estado Positronic e política por projeto
                                      └── auditoria

MCP upstream do OpenCode ──► configuração local de um Gateway por projeto
                              └── docker mcp gateway run --profile <id> (stdio)

Agente ──► descoberta e chamada MCP ──► gate Positronic ──► Gateway
```

O `activeConfigs(projectPath)` continua sendo o ponto de injeção em `src/mcp/index.ts`. Ele gera **uma** configuração local do Gateway para o projeto, com nome de MCP estável, e não uma configuração por servidor. O Gateway tem perfil efetivo próprio para cada projeto; o nome Docker deve incluir uma chave estável do projeto para evitar colisões, pois o namespace de profiles da Docker não segue as pastas Positronic. A configuração MCP declarada pelo usuário (`cfg.mcp`) continua tendo precedência em colisões de nome, com aviso visível. Não sobrescrever um perfil Docker existente que não pertença ao Positronic.

### Global e local

- Definições globais ficam em `$POSITRONIC_HOME/mcp/profiles/<name>.json`; definições locais em `<projectPath>/.positronic/mcp/profiles/<name>.json`. Esses arquivos são **especificações Positronic**, não profiles Docker gerenciados apenas por cópia de arquivo.
- `<projectPath>/.positronic/mcp.json` guarda ativações com `schemaVersion: 2` e entradas `{scope, name}`. A ativação global é guardada em `$POSITRONIC_HOME/mcp/activation.json`; uma definição global não é ativada automaticamente para todos os projetos. A composição usa as ativações globais e locais, e a entrada local vence colisões pelo identificador lógico do servidor.
- Para cada projeto, reconciliar a composição em um profile Docker gerado. Reconciliar é idempotente: calcular diff, validar origens e imagens, aplicar mudança sob o lock já existente, confirmar o resultado e só então publicar a ativação. Em falha, preservar o último estado válido e registrar o erro. O lock cobre a operação de leitura, reconciliação e gravação; não afirmar atomicidade transacional entre arquivos e Docker.
- Uma alteração global requer reconciliar os projetos registrados antes de ser considerada concluída. Registrar falhas por projeto e permitir retry; não remover profiles ativos de outros projetos. A remoção de uma ativação local não executa `docker mcp profile remove` em um profile compartilhado.
- Profile Docker e credenciais OAuth são estado do Docker. A documentação Docker informa que credenciais OAuth são compartilhadas entre profiles. A política Positronic controla **acesso do agente**, mas não separa contas do mesmo serviço entre projetos.

### Confiança e invocação

`policy.mcp.trustedCatalogs` é uma extensão versionada do schema em `@positronic/policy-hierarchy`, não um JSON ad hoc. O valor inicial efetivo é `[]`. Para permitir uma chamada do agente, o projeto deve listar explicitamente a identidade **exata e verificável** do catálogo: referência por digest, se suportada pelo CLI, ou referência versionada acompanhada do digest do conteúdo obtido após o pull. A política global pode restringir esse conjunto; workspace e sessão só podem restringi-lo ainda mais. Ausência de entrada em um nível não é veto adicional, mas ausência de opt-in do projeto é. Não aceitar globs, `:latest` nem confiar apenas no nome do profile. A origem é resolvida da definição do servidor e conferida contra o catálogo instalado; se não for possível provar a origem, negar.

O gate deve operar tanto na **descoberta** quanto na **chamada** da tool. Expor um servidor no Gateway sem filtrar as tools publicadas pelo MCP upstream contornaria `mcp.invoke`. Implementar a checagem na fronteira de integração MCP usada pelo agente, antes de registrar ferramentas e novamente antes de cada chamada; executar a operação do operador por caminho separado. Verificar profile ativo, referência do catálogo, ferramenta habilitada e política vigente em cada chamada. Um `docker mcp tools call` direto ou um `docker mcp gateway run` manual fora do wrapper não recebe as garantias Positronic e não deve ser apresentado como superfície agent-allowed.

Para servidores locais, validar o digest da imagem efetivamente referenciada na entrada e rejeitar tag mutável onde o pin for obrigatório. `validateManifest` permanece apenas para manifests F2.1; o novo formato precisa de validador próprio. Para servidores remotos, decidir e registrar uma política separada antes de habilitar chamadas do agente. Verificação de assinatura, quando disponível no Gateway, complementa a validação de digest; não substitui a identificação da origem. Secrets e OAuth permanecem no mecanismo Docker, sem logar credenciais.

### Auditoria e falhas

Gravar tentativas permitidas e negadas em `$POSITRONIC_HOME/logs/audit.jsonl`, com `ts`, capability, invoker, projeto, sessão quando houver, profile, servidor, tool, decisão, motivo, resultado e duração. Nunca gravar argumentos, respostas, tokens ou ambiente; um hash dos argumentos só entra se houver caso de uso e normalização estável. Antes de executar mutações e chamadas agent-allowed, registrar a decisão de autorização de forma durável; se a gravação falhar, negar a operação. Registrar o resultado depois e sinalizar falha de auditoria. Reusar rotação e retenção do audit log existente, verificando a implementação real antes de prometer 10 MB ou 30 dias.

Ausência do plugin MCP degrada só a capability MCP. Ausência do Desktop CLI degrada só as ações Desktop. Timeouts para comandos curtos não se aplicam ao Gateway `stdio`, que vive enquanto o cliente MCP estiver conectado. O wrapper deve limitar saída de comandos de diagnóstico, interromper subprocessos em cancelamento e tratar stderr sem exibir segredos.

## Superfície proposta

Os nomes MCP abaixo usam o prefixo `experimental.positronic.mcp.*`; os nomes Desktop usam `experimental.positronic.docker.desktop.*`. São contratos de trabalho. Antes de congelar a contagem de capabilities e gerar documentação, registrar cada método com `@capability`, invoker, schema de entrada e saída, e conferir a CLI disponível na versão fixada. Evitar a promessa anterior de “33 capabilities”: as listas do rascunho não fechavam a contagem e misturavam comandos Docker, comandos Positronic e ações sem substrato comprovado.

| Área | Ações Positronic | Substrato ou regra |
|---|---|---|
| Catálogos | `catalog.list`, `catalog.show`, `catalog.search`, `catalog.pull` | `docker mcp catalog ls/show/server ls/pull`; busca filtra a lista local |
| Publicação | `catalog.create`, `catalog.push` | Operator-only, se F5 também mantiver autoria; `docker mcp catalog create/push` |
| Definições | `profile.list`, `profile.show`, `profile.activate`, `profile.deactivate`, `profile.tools` | Estado Positronic; reconciliação usa `docker mcp profile create/show/server add/server remove/tools` |
| Servidores | `server.inspect`, `tools.list` | `docker mcp catalog server inspect <catalog> <server>`; descoberta MCP pelo Gateway do profile efetivo para listar tools |
| Política | `policy.trusted.list/add/remove` | Escrita atômica do documento de policy e validação da referência OCI |
| Invocação | `invoke` | Gate na descoberta e chamada MCP; origem exata e tool permitida |

Leituras e buscas podem ser chamadas pelo agente sem alterar estado; `invoke` exige o gate acima. Ativação, desativação, pull, publicação, allowlist e mudança de política são ações do operador, mesmo em `trust: full`. `profile.tools` deve seguir a granularidade por tool documentada; ativar ou desativar todas as tools de um servidor só como atalho explícito. Remover o gerenciamento genérico de containers (`containers.down/logs/list`) da nova API: o Gateway controla o ciclo de vida e não há label Positronic garantida. Preservar os comandos F2.1 apenas durante a janela de migração para containers antigos cujo ownership possa ser comprovado.

### Docker Desktop opcional

Implementar somente comandos documentados e presentes no binário detectado. A integração não é pré-requisito para MCP standalone.

| Leitura | CLI |
|---|---|
| `desktop.status`, `desktop.version`, `desktop.logs` | `docker desktop status`, `version`, `logs` (limitar saída no wrapper) |
| `desktop.update.check` | `docker desktop update --check-only` |
| `desktop.engine.list` | `docker desktop engine ls`, somente Windows |
| `desktop.kubernetes.status` | `docker desktop kubernetes status`, quando disponível |

| Mutação | CLI |
|---|---|
| `desktop.start`, `stop`, `restart` | `docker desktop start/stop/restart` |
| `desktop.update.apply` | `docker desktop update` |
| `desktop.engine.use` | `docker desktop engine use`, somente Windows |
| `desktop.kubernetes.reset` | `docker desktop kubernetes reset-cluster` |
| `desktop.feature.enable/disable` | Apenas subcomandos de feature suportados pelo CLI instalado; a referência atual documenta `model-runner` |
| `desktop.diagnose`, `desktop.diagnose.upload` | `docker desktop diagnose`, com `--upload` somente na ação explícita de upload |

As mutações Desktop, inclusive diagnóstico que cria um bundle local, exigem autorização **aplicada em código** na CLI, TUI, HTTP e invocação pelo agente. Skill instrui o agente a pedir consentimento, mas não é uma barreira de segurança. `diagnose.upload` requer consentimento específico para envio externo. Não injetar opções não documentadas para automatizar confirmação; se `update` pedir interação, devolver estado `interaction-required`. Na API HTTP, leitura de logs e dados de diagnóstico também requer autenticação, pois podem conter dados do host.

## Entregas em ordem

### F5.0 — Contrato e prova do substrato

1. Fixar versão suportada do plugin MCP e matriz Desktop 4.63+, plugin standalone com Docker Engine e Desktop CLI ausente. Capturar `--help` dos comandos usados, formatos de saída e comportamento de profiles no host alvo.
2. Emendar ADR 0004-bis e ADR 0006; corrigir skills e guia de operação. Resolver como validar digest de entradas do catálogo, como tratar servidores remotos e como o agente acessará o Gateway com gate real.
3. Registrar a referência OCI do catálogo F3 e seu fluxo de publicação como dependência verificável. Se F3 não o entregar, criar tarefa F3 explícita antes do E2E de catálogo customizado.

### F5.1 — Adapter e modelo de estado

Criar adapter de CLI em `source/opencode/packages/positronic-mcp-docker/src/` com argv em array, timeout para comandos curtos, saída limitada e erros tipados. Estender schemas para definições global/local e ativações v2. Implementar reconciliação de profile efetivo por projeto, com nomes reservados, lock, rollback e leitura v1. Manter `activeConfigs` como contrato da integração MCP e gerar uma entrada Gateway `stdio` por projeto. Testar colisões de nomes, alterações globais, falhas parciais e host sem plugin.

### F5.2 — Catálogo e política

Implementar listagem, inspeção e pull de catálogos, verificação de origem e digest, allowlist por tool e extensão versionada da policy. Exercitar catálogo público em leitura. Para o catálogo F3, exigir pull por referência versionada, persistir e conferir o digest do conteúdo, validar schema/assinatura conforme suporte real, e exigir ativação **manual** de cada servidor. Não ativar automaticamente `server-mcp.feature-mcp` nem instalar skills ao adicionar um catálogo confiável: confiança para invocação não autoriza mudança de configuração ou instalação.

### F5.3 — Gate MCP e auditoria

Filtrar descoberta e chamada no `src/mcp/index.ts` ou na camada MCP que publica as tools ao modelo; revalidar a política na chamada. Cobrir acesso por `cfg.mcp` e por outras rotas de chamada expostas ao agente para evitar bypass. Integrar audit log de allow, deny e falha. Um operador pode invocar fora do gate agent-allowed, com identidade e auditoria próprias. Testar projeto sem opt-in, origem divergente, `:latest`, tool desabilitada, policy alterada após descoberta, falha de audit log e servidor remoto.

### F5.4 — Interfaces

Atualizar `source/opencode/packages/opencode/src/cli/cmd/positronic-mcp-docker.ts`, a rota HTTP em `source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts` e `McpView` em `source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx`. A CLI deve usar `catalog`, `profile`, `server`, `tools` e `policy`; `registry` antigo permanece somente como alias de leitura durante uma release. As interfaces devem resolver projeto por caminho/chave, exibir escopo e perfil efetivo e exigir o mesmo gate de operador para mutações. HTTP de escrita requer autenticação administrativa comprovada no servidor; se ela ainda não existir, não publicar endpoint de escrita. HTTP de leitura deve seguir a política de exposição do dado, sem prometer “sem auth” para logs ou policy.

Na TUI, começar por catálogos, profiles e tools; apresentar Desktop apenas quando instalado. Confirmar mutações na própria UI. Definir teclas após confrontar os atalhos do OpenTUI e testar navegação; não reservar `Ctrl+D`, `Ctrl+L` ou `Tab` sem verificar conflitos. Não assumir quantidade fixa de abas ou tamanho de implementação.

### F5.5 — Migração e compatibilidade

Criar `positronic/scripts/migrate-mcp-docker.ts` ou script no local de scripts do pacote, com `--dry-run`, backup e relatório por projeto. Ler `$POSITRONIC_HOME/mcp/registry.json` e `<projectPath>/.positronic/mcp.json` v1; converter apenas manifests representáveis no novo formato. Para cada imagem, confirmar digest e configuração equivalente; mounts, rede e secrets exigem análise explícita. Não criar nem fazer push de catálogo automaticamente. Manter leitor v1 por uma release, com aviso e sem gravar `legacy: true` em registros v2. Não apagar registry, profiles ou containers F2.1 antes de validar equivalência e obter ação explícita do operador.

Documentar mapeamento real de comandos: `pull <manifest>` não equivale a `catalog pull <oci>`, e `activate <project> <manifest>` só pode ser redirecionado após migração desse manifest. `up/down/logs/containers` antigos não ganham aliases sobre containers do Gateway. Criar guia de migração e changelog.

### F5.6 — Desktop, observabilidade e encerramento

Adicionar adapter Desktop opcional, com detecção de comandos e versão, gating de plataforma e autorização aplicada em código. Expor status e erros na TUI/CLI; publicar ações HTTP somente após autenticação administrativa. Medir invocações e denies por contadores locais sem labels de alta cardinalidade como sessão ou argumentos. Definir storage e rota de métricas só depois de confirmar que `$POSITRONIC_HOME/state.sqlite` e exposição Prometheus são contratos existentes; não tratá-los como reuso pronto.

Depois da migração e da janela de compatibilidade, remover `broker.ts` e referências órfãs, atualizar a documentação gerada com `bun scripts/generate-capabilities-docs.ts` a partir dos `@capability` reais e atualizar os templates de skill. Não fixar contagens antes dessa geração.

## Verificação e critérios de aceite

| Camada | Evidência requerida |
|---|---|
| Contrato | Comandos e opções usados existem na versão Docker fixada; matriz Desktop e standalone registrada |
| Estado | Ativação local/global compõe o profile efetivo sem colidir entre projetos; falhas preservam estado anterior |
| Segurança | Descoberta e chamada negadas sem opt-in, origem exata e tool habilitada; nenhuma mutação do agente passa só por instrução de skill |
| Supply chain | Imagem local validada por digest; assinatura conferida quando suportada; remoto segue decisão específica |
| Auditoria | Allow, deny e erro persistidos sem payload sensível; falha de gravação impede ação sensível |
| Interfaces | CLI, TUI e HTTP aplicam a mesma autorização; HTTP mutante não abre sem auth administrativa |
| Migração | `--dry-run`, backup, conversão de projetos reais com permissão do operador e rollback documentado |
| Integração | E2E com catálogo F3 publicado em referência fixa, Gateway `stdio`, tool real e Desktop ausente |

Rodar testes por pacote conforme `positronic/AGENTS.md`, smoke Docker em ambiente isolado e verificação da documentação gerada. Não testar contra profiles ou containers de uso pessoal. A entrega está concluída quando os critérios acima passarem, os ADRs e skills refletirem o comportamento implementado e o guia permitir migrar sem perda de configuração.

## Riscos e pendências de decisão

1. **Docker CLI em evolução:** pin por versão e teste de contrato. A documentação de CLI diz 4.62+, enquanto a página de profiles pede 4.63+; usar 4.63+ como baseline Desktop até prova contrária.
2. **Profiles Docker são globais ao host:** nomes reservados, reconciliação por projeto e proibição de editar profiles alheios.
3. **Gateway gerencia containers:** sem label ou identificador de ownership comprovado, não oferecer `docker rm -f` como capability F5.
4. **Catálogo e imagem são objetos distintos:** resolver digest do servidor local antes da ativação; decidir política para remotos e imagens sem digest.
5. **Credenciais OAuth compartilhadas:** documentar o alcance entre profiles e impedir promessa de isolamento por projeto.
6. **Marketplace F3 incompleto para este fluxo:** especificar artefato OCI e versão antes do E2E; skills existentes exigem revisão e aprovação próprias.
7. **Autorização Desktop:** definir a política efetiva de agente, operador e HTTP no ADR 0006; `trust: full` e texto de skill não substituem consentimento para manutenção do host e upload.

## Fontes

- Código F2.1: `source/opencode/packages/positronic-mcp-docker/src/{schema,store,service,broker}.ts`, `source/opencode/packages/opencode/src/mcp/index.ts`, CLI, HTTP e TUI citados acima
- [Plano F3](./POSITRONIC_F3_EXECUTION_PLAN.md), [ADR 0004-bis](../decisions/0004-bis-mcp-docker-catalog.md), [ADR 0005](../decisions/0005-project-organization.md), [ADR 0006](../decisions/0006-permissive-default.md)
- [Docker: Use MCP Toolkit from the CLI](https://docs.docker.com/ai/mcp-catalog-and-toolkit/cli/)
- [Docker: MCP Profiles](https://docs.docker.com/ai/mcp-catalog-and-toolkit/profiles/)
- [Docker: MCP Gateway e instalação manual](https://docs.docker.com/ai/mcp-catalog-and-toolkit/mcp-gateway/)
- [Docker: MCP Catalog](https://docs.docker.com/ai/mcp-catalog-and-toolkit/catalog/)
- [Docker: Desktop CLI e referência de comandos](https://docs.docker.com/desktop/features/desktop-cli/)
- [docker/mcp-gateway: comandos atuais do plugin](https://github.com/docker/mcp-gateway)
