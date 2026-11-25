# Plano 14 — Organização do repositório Positronic

| Campo | Valor |
|---|---|
| Estado | Em execução; etapas 0 e 1 concluídas |
| Data | 2026-11-25 |
| Decisor | Bill Kopp |
| Diagnóstico de origem | [Avaliação da organização do repositório](../reports/POSITRONIC_REPOSITORY_ORGANIZATION_ASSESSMENT_2026-11-25.md) |
| Referência da avaliação e início | `fc0847053945ee16cbf0344c7938520a05e85fb4` em `main`, com base OpenCode fixada em `3dd1b3053979971d8eb03ef37b29de07b892d95c`. |
| Registro da execução | Este plano |

## 1. Resultado esperado

Quem chegar ao repositório deve conseguir identificar o produto Positronic, encontrar os guias adequados ao seu ambiente e distinguir capacidades suportadas, código incorporado do OpenCode e histórico de desenvolvimento. Quem mantiver o código deve conseguir localizar o responsável por cada componente, entender quem o consome e avaliar o impacto de movê-lo ou removê-lo.

O escopo cobre a navegação, a revisão documental, o inventário de workspaces e ferramentas, a retirada de material herdado com destino definido e as mudanças de layout que o inventário justificar. O layout inicial continua com os workspaces em `packages/`, a documentação do produto em `positronic/docs/` e a procedência em `positronic/upstream/` e `vendor/opencode/`. Alterações da base upstream, da autoridade de `opencode serve`, de interfaces públicas ou do estado das instalações têm escopo próprio. [ADR 0001](../decisions/0001-fork-strategy.md) · [ADR 0043](../decisions/0043-core-boundary.md) · [ADR 0044](../decisions/0044-build-support.md) · [ADR 0057](../decisions/0057-native-agent-runtime.md)

## 2. Ordem de execução

| Etapa | Depende de | Entrega |
|---|---|---|
| 0. Linha de base | Início da execução | Referência Git, inventário inicial e problemas preexistentes nos caminhos afetados |
| 1. Entradas do produto | 0 | README, contribuição e segurança coerentes com o Positronic |
| 2. Navegação e fontes vigentes | 1 | Índices, arquitetura, guias e documentação gerada reconciliados |
| 3. Triagem do legado documental | 0 | Destino proposto por conjunto documental e lotes preparados |
| 4. Mapa técnico | 0 | Mapa por fluxo e registro de consumidores de workspaces, scripts e assets |
| 5. Limpeza e mudanças de estrutura | 2 e 3 para lotes documentais. 4 para lotes técnicos, com 2 ou 3 quando afetarem os índices ou dependerem da triagem documental | Lotes aplicados, adiados ou descartados com justificativa |
| 6. Revisão e encerramento | 1 a 5 no escopo aprovado, com o destino dos lotes registrado | Navegação verificada, resultados registrados e pendências encaminhadas |

As etapas 3 e 4 podem avançar enquanto se corrigem as entradas. Aplicar a matriz da seção 5 a todos os lotes, inclusive às edições de documentação gerenciada das etapas 1 e 2. Integrar lotes que alterem o catálogo ou os mesmos arquivos em sequência, mantendo o diff de cada lote restrito ao seu escopo. As mudanças físicas são opcionais e dependem do benefício demonstrado pela triagem ou pelo mapa técnico.

Usar as caixas da seção 3 para acompanhar o progresso. Marcar cada tarefa após cumprir a entrega aplicável. Quando uma ação for condicional, registrar o motivo do adiamento, descarte ou da inaplicabilidade na seção 6 antes de marcar o item. Cada etapa termina quando atender ao seu critério de conclusão.

## 3. Etapas de trabalho

### Etapa 0 — Fixar a linha de base

- [x] Registrar o commit real de início, o estado do checkout, o SHA da base incorporada e os resultados anteriores que continuam válidos. Usar o commit da avaliação para consultar os achados originais e revalidar os pontos que mudaram desde então.
- [x] Iniciar o inventário na documentação de desenvolvimento com os arquivos rastreados por grupo. Incluir raízes de documentação, traduções, ADRs, guias, código e assets, manifestos de workspaces, workflows, ferramentas de empacotamento e metadados de procedência. Identificar material gerado, material entregue numa release e registros datados.
- [x] Cruzar o inventário com `managedPaths`, `source-map.json` e as famílias do catálogo. Levantar os links de entrada para documentos candidatos a mudança e registrar problemas já existentes nos caminhos afetados. [Catálogo](../../upstream/patches.json) · [Mapa de origem](../../upstream/source-map.json) · [Famílias](../../upstream/families.json)
- [x] Registrar no inventário, por grupo, caminho, função, origem, fonte de autoridade, consumidores conhecidos, ação proposta, verificação e pendência. Vincular o inventário na seção 6 deste plano.

**Concluída quando** houver uma referência Git reproduzível, um inventário inicial com cobertura dos grupos do relatório e uma forma de distinguir problemas novos de problemas anteriores.

### Etapa 1 — Corrigir as entradas mais visíveis

- [x] Reescrever o README raiz em português como entrada do Positronic. Apresentar a proposta, capacidades com escopo verificado, desenvolvimento, guias de operação e relação com o OpenCode. Remeter a instalação nativa e OCI aos guias aplicáveis. Levar caminhos de candidatas e relatos de uma máquina para o histórico correspondente, usando as evidências existentes quando já contiverem o registro.
- [x] Converter `positronic/README.md` em um mapa curto da subárvore. Retirar da entrada atual o roteiro pré-F3, a indicação de F2 como plano vigente e o status Docker copiado de registros antigos. Conservar instruções úteis, como as do Journal Navigator, na referência da capacidade quando ainda forem válidas.
- [x] Revisar `CONTRIBUTING.md` contra os comandos e o CI atuais. Documentar Bun 1.4.2, instalação de dependências com lock fixado, testes por pacote, checks proporcionais, fluxo do único owner e incorporação seletiva por SHA. Encaminhar leitores ao upstream quando a intenção for contribuir para o OpenCode.
- [x] Corrigir `SECURITY.md`. Descrever as fronteiras e responsabilidades aplicáveis ao Positronic a partir de código e ADRs. Remover o encaminhamento indevido de relatos do Positronic ao canal do OpenCode. Se Bill já tiver definido o canal do Positronic, documentá-lo. Se a decisão estiver pendente, registrá-la na seção 6 e concluir a correção de identidade.
- [x] Revisar `README.br.md` e os links visíveis para traduções. Identificar o conteúdo herdado e seus comandos como referentes ao OpenCode e encaminhar o leitor ao README raiz para o Positronic. Preparar o destino definitivo das traduções na etapa 3.

**Concluída quando** o README raiz apresentar o Positronic, `positronic/README.md` e `README.br.md` conduzirem o leitor a essa entrada, os comandos e links revisados tiverem fonte verificável e as alegações de runtime distinguirem diretriz, checkout e evidência datada. [README raiz](../../../README.md) · [README de positronic/](../../README.md) · [README.br.md](../../../README.br.md) · [Contribuição](../../../CONTRIBUTING.md) · [Segurança](../../../SECURITY.md)

### Etapa 2 — Estabelecer navegação e fontes vigentes

- [ ] Transformar `positronic/docs/README.md` em índice por tarefa. Dar caminhos diretos para conhecer o produto, desenvolver, operar uma instalação, consultar contratos e encontrar decisões, planos e evidências. Vincular o inventário de desenvolvimento e criar referências cruzadas para `docs/` da raiz enquanto os arquivos estiverem nos dois lugares.
- [ ] Atualizar a visão de arquitetura e os pontos de entrada operacionais usando a fonte correspondente a cada tipo de afirmação.

  | Afirmação | Fonte mantida |
  |---|---|
  | Direção ou contrato decidido | ADR vigente, com links para decisões complementares |
  | Comportamento oferecido pelo checkout | Código, testes pertinentes e referência da interface |
  | Resultado observado em fixture ou release | Plano, evidência ou relatório com data, ambiente e identificação da release quando aplicável |
  | Estado de uma implantação que será operada | Inspeção do launcher, serviço, versão, HOME e Engine quando aplicável |

- [ ] Reconciliar as seções de planos ativos, arquivo e sequência recomendada. Refletir o encerramento do Plano 13 e das issues 0029 e 0048 por decisão de Bill em 2026-11-25, com a limitação aceita para mensagens históricas sem `time.completed`. Tratar os demais planos encerrados como histórico, preservando os motivos, as lacunas e os vínculos relevantes para os Planos 5 e 6. [Plano 13 arquivado](closed/13-POSITRONIC_ISSUES_0029_0048_REGISTRY_AND_PASTE_PLAN.md#registro-de-execução)
- [ ] Enxugar as duplicações nos dois `AGENTS.md` no trecho que descreve estado e navegação, mantendo comandos, precedência e regras operacionais. Classificar `TEST-GUIDE.md` em procedimentos de desenvolvimento, regressões específicas e registros históricos. Manter os guias nativo e OCI associados às condições em que se aplicam, inclusive recuperação. [Guia nativo](../guides/native-broker.md) · [Guia OCI](../guides/docker-runtime.md)
- [ ] Revisar `CONTEXT.md` à luz do código e dos consumidores de sessões V2. Explicar a distinção entre nome do produto, versão de release, pin upstream, nomes de pacote e binário. Preservar os termos contratuais de contexto, sessão e execução que o código usa.
- [ ] Atualizar a introdução de capabilities em sua fonte geradora, regenerar com `bun run docs:capabilities` e conferir o resultado. Manter documentação de interface TUI ao lado das feature plugins onde esse é o contrato atual. [Gerador](../../../scripts/generate-capabilities-docs.ts) · [Capacidades](../capabilities/README.md) · [ADR 0045](../decisions/0045-documentation-assets.md)

**Concluída quando** cada tema central tiver uma referência indicada, os índices identificarem o histórico, e os procedimentos Docker e nativo apontarem para o ambiente correto. Verificar percursos partindo do README raiz para desenvolvimento, instalação, operação, recuperação, decisão upstream e plano ativo. [Índice de documentação](../README.md) · [Arquitetura](../architecture/ARCHITECTURE.md) · [Índice de planos](README.md)

### Etapa 3 — Dar destino à documentação herdada

- [ ] Revisar as traduções da raiz, `packages/docs/`, documentação de site em workspaces herdados, READMEs locais de pacotes, `docs/` da raiz, `positronic/docs/TUIs/` e referências de fases antigas. Verificar, por conjunto, identidade declarada, origem, uso em publicação e vínculos com código, assets ou evidências. [Starter Mintlify](../../../packages/docs/README.md) · [Documentação de TUI](../TUIs/)
- [ ] Para o starter Mintlify, levantar scripts, rotas de publicação, configuração e dependências antes de propor arquivamento ou retirada. Para traduções, registrar quais idiomas terão manutenção, quais ficam como referência upstream e quais aguardam decisão. Para `positronic/docs/TUIs/`, registrar a função de cada documento, como especificação de interface, rascunho de design ou registro de execução.
- [ ] Registrar um destino proposto para cada conjunto no inventário. **Manter** contratos de componentes usados. **Adaptar** texto que explica um fluxo suportado pelo Positronic. **Identificar como upstream** material de consulta com origem verificável. **Arquivar** decisões e evidências com valor histórico. **Propor retirada** para exemplos e cópias sem função mantida, após pesquisar seus consumidores.
- [ ] Preparar os lotes documentais para a etapa 5 com lista de arquivos, origem, destino, links a atualizar e avisos de licença. Prever a manutenção do caminho ou um aviso de redirecionamento para links externos conhecidos. Preservar evidências datadas e seus vínculos mesmo quando a orientação que as citava for substituída.

**Concluída quando** cada grupo tiver um destino proposto ou uma decisão pendente registrada, e a pesquisa de consumidores dos candidatos a retirada estiver no inventário. A etapa 5 aplica o tratamento aos lotes com destino definido.

### Etapa 4 — Mapear código e suporte, com foco em positronic/

- [ ] Completar o inventário iniciado na etapa 0 com os workspaces declarados, inclusive os aninhados. Mapear dependências locais de produção e desenvolvimento, imports estáticos e dinâmicos, exports, assets, código gerado e chamadas em scripts. Usar manifestos e lock para o mapa inicial e confrontar os resultados com executáveis, CI, Dockerfiles e empacotamento. [Manifesto raiz](../../../package.json) · [Workflow de verificação](../../../.github/workflows/check.yml)
- [ ] Traçar a cadeia desde cada entrada até seus consumidores. Cobrir binário e servidor nativos, TUI e CLI, build e recuperação OCI, MCP e ponte host, SDK legado e Client gerado, checks e testes. Documentar V1/legado e V2 onde ambos importarem para a análise. Incluir usos indiretos de `ui`, `app`, `desktop`, `web`, `console`, `stats`, `slack` e outras superfícies herdadas.
- [ ] Mapear o suporte sob `positronic/`, incluindo `build/`, `runtime/`, `compose/`, `scripts/`, `share/`, `systemd/`, `tests/`, `upstream/` e o Dockerfile. Para cada entrada, registrar chamadores, caminhos relativos, arquivos empacotados e compatibilidade exigida pelas releases anteriores com suporte. Distinguir template fonte, espelho validado no build, asset entregue e cópia instalada. Verificar em particular o instalador nativo, a unit e o seed, e o fluxo OCI de atualização e retorno. [Build nativo](../../scripts/positronic-native-build.py) · [Empacotamento](../../build/package.ts) · [Runbook P6](../guides/POSITRONIC_P6_RECOVERY_RUNBOOK.md)
- [ ] Incluir os conjuntos auxiliares da raiz, como `.github/`, `install`, `flake.nix`, `flake.lock`, `nix/`, `infra/`, `github/`, `script/`, `scripts/`, `patches/`, `artifacts/`, `specs/`, `sdks/` e `perf/`. Verificar caminhos de automação, distribuição ou dados de teste antes de propor mudanças.
- [ ] Classificar cada workspace e conjunto auxiliar como obrigatório no produto, suporte de build/teste, superfície opcional, referência/histórico, candidato à retirada ou uso ainda indeterminado. Registrar o consumidor observado, a evidência e a consequência de uma remoção. O status de suporte público deve refletir uma decisão de produto e a evidência disponível.

**Concluída quando** cada workspace declarado e conjunto de suporte citado tiver classificação, e cada fluxo mantido tiver pontos de entrada, consumidores e checks identificados. Quando o uso de um componente permanecer indeterminado, registrar a lacuna e adiar sua retirada ou qualquer movimento que possa afetar seus consumidores.

### Etapa 5 — Aplicar os lotes de limpeza e layout

- [ ] Aplicar os lotes documentais com destino definido quando suas dependências estiverem concluídas. Agrupar adaptações, movimentos e exclusões por assunto para manter o histórico legível. Atualizar links e referências de geração no mesmo lote.
- [ ] Selecionar mudanças técnicas que tragam benefício demonstrável, como concentrar ferramentas do mesmo fluxo ou retirar uma superfície herdada cujo conjunto de consumidores tenha sido identificado. Para cada lote, registrar caminhos de origem e destino, consumidores internos e externos conhecidos, alterações de manifestos e lockfile, artefatos afetados, compatibilidade esperada e forma de reversão. Manter os movimentos de código limitados à reorganização e às adaptações de caminho que ela exigir.
- [ ] Atualizar scripts, testes, CI e package exports que dependam dos caminhos. Preservar a direção de dependências, uma identidade Effect, o lockfile Bun do monorepo e a compatibilidade de protocolos e estado. Comparar inventário de artefatos e pontos de entrada antes e depois nos builds afetados. Preservar avisos de copyright e licença nos materiais distribuídos.
- [ ] Conferir na comparação com a base como o catálogo registra movimentos e exclusões de fontes incorporadas. O verificador também protege arquivos históricos exclusivos do fork. Se a retirada de um desses arquivos exigir uma extensão do catálogo, manter o arquivo até haver um tratamento auditável e testado. Preservar o mapa histórico e as verificações de integridade. [Ferramenta do fork](../../scripts/positronic-fork.py) · [ADR 0044](../decisions/0044-build-support.md) · [ADR 0045](../decisions/0045-documentation-assets.md)
- [ ] Validar cada lote isolado com a matriz da seção 5. Se falhar, corrigir o lote ou adiá-lo e reverter as mudanças desse lote, incluindo catálogo, CI e referências. Em histórico compartilhado, usar reversão normal de commit quando aplicável.

**Concluída quando** cada lote selecionado estiver verificado ou tiver decisão registrada de adiamento ou descarte. Renomear pacotes públicos, trocar a autoridade do servidor, migrar o HOME ou retirar um fluxo de recuperação suportado exige uma decisão de escopo própria.

### Etapa 6 — Revisar o resultado e encerrar

- [ ] Percorrer novamente os caminhos de leitor da etapa 2, incluindo a busca por material upstream, procedimentos históricos e documentos gerados. Conferir os links e âncoras adicionados ou afetados, além dos links de entrada dos arquivos movidos.
- [ ] Conferir que cada grupo da avaliação tem destino ou decisão pendente registrada, cada workspace tem classificação e cada rotina documentada aponta para a fonte atual. Reunir resultados dos lotes e pendências por tema neste plano, com links para commits e verificações quando existirem.
- [ ] Conferir os links para o inventário na documentação do checkout e registrar o estado final do plano. Encaminhar decisões de produto ou incompatibilidades ainda abertas ao local apropriado e manter seu efeito identificado.

**Concluída quando** as entradas estiverem coerentes, as verificações proporcionais aos lotes passarem e as pendências remanescentes tiverem destino e consequência registrados. A conclusão deste plano cobre a organização do checkout e a evidência técnica dos ambientes usados na validação.

## 4. Decisões de produto e trabalho que pode avançar

| Decisão quando necessária | Lote dependente | Trabalho independente |
|---|---|---|
| Canal real de divulgação e escopo público de suporte | Documentar o canal oficial e o escopo da política de segurança | Corrigir a identidade, as referências e a descrição das fronteiras |
| Suporte futuro a web, desktop, SDKs e integrações herdadas | Retirar ou declarar suporte a uma superfície com impacto externo | Mapear consumidores, builds e evidência de uso |
| Site de documentação e idiomas mantidos | Publicar conteúdo ou retirar referências cuja manutenção está em discussão | Distinguir documentação do produto e referência upstream |
| Política de compatibilidade de nomes, CLI, APIs e dados | Renomeações e mudanças observáveis por consumidores | Organizar documentação e código preservando os contratos atuais |

Bill decide mudanças de produto, escopo ou risco material. Dentro do trabalho autorizado, o mapa de consumidores e os checks orientam as escolhas rotineiras de execução. Os planos de catálogo MCP e skill Docker/MCP seguem seus próprios critérios. A reorganização documental pode avançar usando a qualificação disponível, indicando os limites que ainda existem. [Plano 5](05-POSITRONIC_F6_0_EXECUTION_PLAN.md) · [Plano 6](06-POSITRONIC_CAPABILITY_MCP_DOCKER_WORKFLOW_SKILL_PLAN.md)

## 5. Verificação por tipo de mudança

| Lote | Verificação esperada |
|---|---|
| Texto ou navegação | Conferir whitespace no diff do lote com `git diff --check` ou equivalente que inclua os arquivos novos. Validar links e âncoras afetados, comandos e fontes das afirmações operacionais. Para conteúdo gerenciado, aplicar também a linha de catálogo |
| Documento gerado | Alterar a fonte e rodar o gerador aplicável. Para capabilities, rodar `bun run docs:capabilities` e `bun run docs:capabilities:check`. Revisar o diff da fonte e da saída |
| Fontes gerenciadas pelo catálogo | Atualizar a ADR da família aplicável, regenerar com `python3 positronic/scripts/positronic-fork.py catalog` e revisar o diff. Incluir os novos caminhos gerenciados no índice Git antes de rodar `bun run check:arch`. Para movimentos, exclusões ou alterações que afetem a reconstrução, ensaiar com `python3 positronic/scripts/positronic-fork.py replay --directory <diretório-vazio>` |
| Workspaces, lock ou dependências | Verificar instalação com `bun install --frozen-lockfile --ignore-scripts`. Rodar `bun typecheck` e as regressões pertinentes nos diretórios dos pacotes atingidos |
| Caminhos ou entradas de geração do Client e do SDK legado | Quando afetados, regenerar o Client com `bun run generate` em `packages/client` e o SDK legado com `./packages/sdk/js/script/build.ts` a partir da raiz. Conferir as saídas e os consumidores |
| Empacotamento, templates, launchers ou recuperação | Construir somente o artefato afetado em ambiente isolado, conferir manifesto e conteúdo de release e usar os fixtures pertinentes de instalação ou retorno. Aplicar a trilha nativa ou OCI conforme os consumidores afetados |

Usar Bun 1.4.2 para os comandos Bun. Registrar na seção 6, por lote, a referência Git, o ambiente, o comando ou a evidência reutilizada, o resultado e seus limites. Distinguir checkout, fixture e release instalada. Comparar falhas preexistentes com a linha de base da etapa 0 e avaliar seu impacto. Resolver falhas introduzidas pelo lote ou adiar a mudança.

## 6. Registro de execução

| Lote | Escopo e caminhos | Decisão ou resultado | Evidência e ambiente | Pendência ou destino |
|---|---|---|---|---|
| Planejamento | Plano 14 e sua entrada no índice | Plano criado com base na avaliação e revisado antes da execução | Checkout `fc08470539` como referência da avaliação | Fixar a linha de base da execução na etapa 0 |
| Etapa 0 | [Inventário inicial](../reference/REPOSITORY_ORGANIZATION_INVENTORY.md) e [manifesto de caminhos](../reference/REPOSITORY_BASELINE_2026-11-25.tsv) | Referência de início `fc0847053945ee16cbf0344c7938520a05e85fb4`; `main` estava dois commits à frente de `origin/main`. Checkout continha índice de planos modificado e plano 14 e avaliação ainda não rastreados, incluídos neste lote. Base incorporada `3dd1b3053979971d8eb03ef37b29de07b892d95c`. | Checkout: 7.850 arquivos rastreados, 7.420 caminhos gerenciados, 7.144 destinos mapeados. `python3 positronic/scripts/positronic-fork.py verify` passou: 28 patches, cobertura ADR/teste, fontes e fronteira. A avaliação usa o mesmo commit; achados editoriais e evidências datadas ali vinculadas continuam válidos para os respectivos ambientes, sem comprovar deployment atual. | Etapas 1–4 aprofundam consumidores, destinos e verificações; nenhum build ou runtime foi requalificado. |
| Etapa 1 | README raiz e de `positronic/`, `CONTRIBUTING.md`, `SECURITY.md`, `README.br.md`, ADR 0045 e catálogo | Entradas reconciliadas com o produto; mapa do Journal Navigator preservado no guia existente. Tradução brasileira identifica comandos upstream. | Checkout: comandos confrontados com manifesto, CI e setup; fronteiras confrontadas com ADRs 0055/0057 e código do servidor. Bun 1.4.2, `bun run check:arch` e replay isolado do catálogo passaram, sem conflitos ou ajustes manuais; links e whitespace conferidos. | Canal oficial de segurança e escopo público de suporte ainda não definidos; classificação das demais traduções na etapa 3. Não houve qualificação de runtime ou instalação. |

Durante a execução, vincular o inventário aqui e acrescentar uma linha por lote concluído, adiado ou descartado. Usar o relatório original para o diagnóstico, o inventário para os componentes e seus consumidores, e este plano para o escopo, as decisões e os resultados.
