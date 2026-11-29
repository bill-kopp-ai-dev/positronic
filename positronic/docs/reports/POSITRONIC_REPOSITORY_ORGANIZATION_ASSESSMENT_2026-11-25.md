# Avaliação da organização do repositório Positronic

**Data:** 2026-11-25

**Referência:** checkout `fc08470539`, branch `main`; base upstream `3dd1b3053979971d8eb03ef37b29de07b892d95c`

**Natureza:** diagnóstico e proposta; não autoriza, por si, mudanças de layout, exclusões, instalação ou publicação.

## 1. Parecer executivo

O Positronic já é um produto com composição, contratos, capacidades e direção próprios, mantido sobre código originado no OpenCode. O repositório ainda apresenta, porém, três identidades ao mesmo tempo: produto Positronic, checkout integral do OpenCode e arquivo de execução de uma instalação específica. O problema mais urgente é a **confiabilidade dos pontos de entrada da documentação**: alguns orientam o leitor para outro produto ou descrevem estados históricos como atuais. Uma reorganização física ampla antes de corrigir isso aumentaria o custo e o risco sem resolver a principal causa da confusão.

Recomendo manter o monorepo e adotar uma organização orientada ao produto em camadas: documentação atual e histórica claramente separadas; inventário explícito de componentes e superfícies suportadas; material upstream identificado como referência; e redução seletiva de conteúdo e código após análise de consumidores. A independência é uma escolha de produto e manutenção, não exige renomear indiscriminadamente `opencode`, remover a procedência ou alterar contratos de runtime.

**Prioridades:** (1) corrigir instruções enganosas de instalação, segurança e estado; (2) estabelecer um índice e uma única referência por assunto; (3) classificar documentação, scripts e pacotes; (4) executar limpezas em lotes rastreáveis; (5) só então considerar mudanças de pacotes, nomes e fronteiras técnicas, com escopo e validação próprios.

## 2. Escopo e método

Foram inspecionados o inventário Git e a estrutura dos diretórios; os READMEs da raiz e de `positronic/`; instruções de agentes; índice de planos; ADRs de estratégia e build; arquitetura; gerador de capabilities; workflow de CI; manifestos e exemplos de documentação herdada; e referências de build ao conteúdo de `positronic/`. A análise é estrutural, com leitura dirigida de exemplos representativos: **não é uma auditoria linha a linha de todos os 7.850 arquivos**, prova de ausência de consumidores ou verificação do deployment em execução. Os números abaixo são do Git neste checkout, não medem complexidade nem uso.

| Recorte | Arquivos rastreados | Observação |
|---|---:|---|
| Repositório | 7.850 | Inclui código incorporado, documentação, assets e testes. |
| `packages/` | 7.169 | Inclui 1.695 em `ui`, 1.033 em `opencode`, 703 em `web`, 643 em `app`, 586 em `console` e 454 em `tui`. Quantidade não significa necessidade operacional. |
| `positronic/` | 394 | Documentação, build, runtime, scripts, templates, testes e catálogo upstream. |
| `positronic/docs/` | 240 | 94 planos, 64 decisões, 25 issues, 19 relatórios, 16 arquivos de capabilities e 22 demais arquivos. Inclui material histórico. |
| `packages/docs/` | 24 | Estrutura Mintlify de exemplo; não é automaticamente a documentação atual do produto. |
| `docs/` da raiz | 16 | Plano operacional histórico, plano V2, modelo de operadores e evidências. |

Há 22 READMEs traduzidos na raiz além do README principal. O inventário não classifica como ativo cada arquivo nem examina todos os idiomas individualmente.

## 3. Achados prioritários

### 3.1. Pontos de entrada identificam produtos e operações diferentes — crítico

- [`README.md`](../../../README.md) apresenta o Positronic, mas sua seção de operação diz que a instalação local usa Docker, inclui caminhos absolutos de uma candidata específica e descreve o serviço nativo como rollback. Já [`plans/README.md`](../plans/README.md) registra uma release nativa instalada e qualificada em 2026-11-24. [`positronic/README.md`](../../README.md) repete o estado Docker, declara F2 como plano atual e contém orientações pré-F3 apesar de F3.8 já estar registrada. Isso é uma **contradição documental**; não determina qual processo está rodando agora. Uma decisão operacional deve partir de inspeção do deployment.
- [`README.br.md`](../../../README.br.md) tem logotipo, links, instalação, downloads e produto OpenCode; recomenda inclusive instalar `opencode-ai@latest`. Um leitor brasileiro pode acreditar que está instalando este projeto, mas esses comandos se referem ao upstream. Os outros READMEs traduzidos exigem classificação, sem presumir que cada um seja idêntico.
- [`SECURITY.md`](../../../SECURITY.md) define o modelo de ameaças do OpenCode e direciona relatos ao advisory e ao email do upstream. Isso não constitui a política ou o canal do Positronic. Não copiar um canal novo sem decisão do owner; enquanto ele não estiver definido, a documentação deve identificar corretamente seu estado.
- [`CONTRIBUTING.md`](../../../CONTRIBUTING.md) pede revisão pela equipe central do OpenCode, PRs e fluxo para outro projeto; isso conflita com o fluxo de único owner no [`AGENTS.md`](../../../AGENTS.md). Partes técnicas ainda podem ser úteis após revisão.

**Ação:** reescrever a entrada principal como apresentação, estado e rotas para guias; tirar detalhes de uma máquina de entradas gerais; tratar traduções herdadas como conteúdo upstream explicitamente identificado, substituir por traduções mantidas ou remover após conferência de links e catálogo. Substituir segurança e contribuição por documentos Positronic revisados; manter atribuição e histórico aplicáveis. Não publicar instruções de instalação como suportadas antes de sua qualificação.

### 3.2. Autoridade e estado estão espalhados — alto

[`positronic/docs/README.md`](../README.md), [`architecture/ARCHITECTURE.md`](../../../docs/concepts/architecture.md), [`positronic/AGENTS.md`](../../AGENTS.md), o README da raiz e o índice de planos repetem status e afirmações operacionais. O índice de planos declara planos 1–4 e 8 administrativamente encerrados, mas a seção de sequência ainda recomenda executar etapas desses mesmos planos; o Plano 13 aparece como fechado, embora um parágrafo o apresente como plano de execução corrente. Isso deve ser reconciliado com as issues e registros, sem converter encerramento administrativo em conclusão técnica.

O índice de documentação e a arquitetura também afirmam que o Docker existente continua operacional até transição, enquanto o índice de planos descreve release nativa instalada. Em [`capabilities/README.md`](../../../docs/reference/capabilities/README.md) o mesmo parágrafo é gerado por [`generate-capabilities-docs.ts`](../../../scripts/generate-capabilities-docs.ts): editá-lo apenas no Markdown não resolve a origem. A arquitetura informa versão F2 de setembro, embora tenha adendos mais recentes; isso dificulta saber quais trechos são normativos.

**Ação:** separar quatro afirmações: **decisão arquitetural**, **comportamento verificado no checkout**, **evidência datada em fixture/release** e **estado operacional corrente, sujeito a inspeção**. Decisões vivem em ADRs; comportamento em referência e guias; trabalho e pendências no índice de planos/issue correspondente; histórico em registros datados. Resumos devem apontar para a fonte, evitando copiar status de deployment. AGENTS deve conter regras de execução e remeter a guias, não ser o único manual para usuários.

### 3.3. Histórico valioso compete com documentação vigente — alto

Os 94 arquivos de planos incluem `closed/` e `deprecated/`; esses registros preservam evidência e limites úteis. Entretanto, fases antigas, decisões originais, adendos e instruções operacionais convivem com orientação vigente. [`positronic/README.md`](../../README.md) exemplifica como uma narrativa antiga pode parecer normativa. Os diretórios `docs/` da raiz e `positronic/docs/` ainda distribuem planos e evidências sem uma explicação clara para o leitor.

**Ação:** preservar registros e datas; criar cabeçalhos curtos de estado e links para a referência atual nos registros historicamente suscetíveis a confusão. Consolidar o índice, não o conteúdo de todos os registros. Ao mover, preservar links ou redirecionamentos em Markdown, atualizar consumidores e manter a proveniência. Não apagar evidência porque uma fase foi encerrada administrativamente.

### 3.4. Documentação upstream herdada tem públicos e destinos indefinidos — alto

[`packages/docs/README.md`](../../../packages/docs/README.md) é o README de um starter Mintlify; `packages/docs/essentials/` e `ai-tools/` são exemplos, e `docs.json` usa identidade OpenCode. Há também READMEs de pacotes upstream e documentação do site em outros workspaces. Nem tudo é lixo: parte pode descrever código ainda compilado, SDKs ou interfaces compatíveis.

**Ação:** classificar cada conjunto como (a) documentação de produto mantida, (b) documentação técnica de componente usado, (c) referência upstream com origem e data, (d) exemplo sem consumidor ou (e) histórico. Para `packages/docs/`, inventariar publicação, scripts e consumidores antes de arquivar/remover; só transformá-lo em site Positronic caso haja decisão de produto e manutenção. Não pressupor que `labs.positronicbean.com` seja endpoint operacional. Eliminar exemplos demonstravelmente inúteis em lote autorizado, preservando licença quando material for mantido.

### 3.5. `positronic/` mistura responsabilidades legítimas — médio/alto

O diretório contém documentação, `Dockerfile`, `build/`, `compose/`, `runtime/`, `scripts/`, `share/`, `systemd/`, `tests/` e `upstream/`. A mistura dificulta navegação, mas não é prova de que deva ser movida: [`positronic-native-build.py`](../../scripts/positronic-native-build.py) lê dados de `build/`, copia `share/` e a unit de `systemd/`; [`positronic/build/package.ts`](../../build/package.ts) empacota templates. Scripts e fixtures fazem parte de fluxos de build, instalação, recuperação e auditoria. Em particular, `share/templates/` pode chegar ao HOME instalado, não é apenas documentação.

**Ação:** no curto prazo, documentar a função e consumidores de cada subárvore, separar em índice scripts de desenvolvimento, distribuição, operação, recuperação e auditoria, e distinguir conteúdo empacotado de ferramentas de checkout. Em eventual reorganização, mover por função apenas com mapa de referências, atualização de scripts/CI, verificação de artefatos e compatibilidade da instalação existente. Não atualizar cópias instaladas nem mover HOME implicitamente.

### 3.6. Código upstream é uma base real, não apenas vendor isolado — alto

`packages/opencode`, `core`, `schema`, `protocol`, `server`, `client`, `tui`, `sdk`, `runtime`, `platform` e capabilities próprias têm contratos compartilhados. A direção de dependências e a identidade única de Effect/lock estão no AGENTS da raiz. [`package.json`](../../../package.json) declara workspaces, scripts de desktop/web/console/stats, dependências e overrides compartilhados. Nomes como `opencode serve`, `@opencode-ai/*`, schemas, diretórios de estado e rotas podem fazer parte de contratos reais. O fato de `packages/web`, `ui` ou `desktop` serem grandes não prova que sejam dispensáveis.

**Ação:** produzir grafo de dependências por build nativo, OCI, TUI, SDK/geração, testes e interfaces eventualmente suportadas; atribuir a cada workspace um estado: essencial, suporte necessário, superfície opcional, apenas desenvolvimento/referência, ou candidato à retirada com prova. Só excluir depois de verificar imports, dependências transitivas, arquivos gerados, CI, pacotes publicados e build/recovery. Não transferir todos os pacotes upstream para `vendor/`: muitos são código de produto ativo. Priorizar fronteiras e clareza sobre mudanças cosméticas de nomes.

### 3.7. Catálogo e atribuição são restrições operacionais — alto

[`positronic/upstream/patches.json`](../../upstream/patches.json) registra SHA e caminhos gerenciados, inclusive READMEs traduzidos, `CONTEXT.md`, `CONTRIBUTING.md` e `SECURITY.md`. [`positronic-fork.py`](../../scripts/positronic-fork.py) confere catálogo, caminhos, source map e replay; [`ADR 0044`](../decisions/0044-build-support.md) requer regeneração e verificação ao alterar fontes incorporadas. A raiz tem licença MIT; a preservação de avisos e licenças de materiais incorporados deve ser conferida por componente, sem supor que renomear ou retirar `vendor/opencode` mantenha automaticamente todas as atribuições necessárias.

**Ação:** qualquer revisão de arquivos gerenciados ou movimento de fontes incorporadas deve planejar catálogo, família de ADR adequada, source map quando aplicável e verificação/replay conforme impacto. Manter SHA e atribuição dos backports; a política de incorporação seletiva está na [ADR 0001](../decisions/0001-fork-strategy.md). Não tratar exclusão documental como exceção automática ao catálogo.

### 3.8. Contratos de nomenclatura e documentação precisam de escopo — médio

[`CONTEXT.md`](../../../CONTEXT.md) chama o documento de “OpenCode Session Runtime”, mas descreve conceitos de sessão relevantes ao código atual; não é seguro removê-lo só pelo título. [`packages/opencode/package.json`](../../../packages/opencode/package.json) tem versão `1.18.31`, enquanto o pacote raiz indica `0.1.0` e a base é identificada por SHA. São identidades diferentes, não prova de versão do produto instalado. Expressões como “upstream”, “OpenCode” e “Positronic” precisam distinguir origem, implementação incorporada, compatibilidade pública e produto.

**Ação:** criar glossário breve e tabela de identidades: nome do produto; versão do checkout/release quando definida; SHA da base; nomes de binário, API, pacotes e estado ainda compatíveis; upstream original. Renomear o título de conceitos adaptados somente após verificação de consumidores. Qualquer alteração de API, pacote, CLI, configuração, paths ou persistência é migração de contrato, não mera edição textual.

## 4. Proposta de organização

### 4.1. Pontos de entrada e públicos

| Entrada proposta | Público | Fonte principal e responsabilidade |
|---|---|---|
| `README.md` | Primeiro contato | O que é o Positronic, arquitetura resumida, estado das superfícies, início seguro e links. Origem OpenCode com atribuição. Sem estado específico de uma máquina. |
| `positronic/docs/README.md` | Navegação | Índice único por público e assunto; distinguir documentação atual de histórico. |
| `SECURITY.md` | Operador e pesquisador | Modelo e contato reais do Positronic, uma vez definidos; esclarecer permissões, rede, Docker e limites, sem prometer sandbox não comprovado. |
| `CONTRIBUTING.md` | Desenvolvimento | Setup, Bun pinado, testes por pacote, checks pertinentes, política de incorporação seletiva e fluxo de owner. |
| `AGENTS.md` | Agentes que alteram o checkout | Invariantes e comandos essenciais; apontar para os guias; evitar duplicar longos históricos. |
| `positronic/README.md` | Quem explora a subárvore | Índice curto do conteúdo e seus consumidores, com link ao README raiz. |

Manter português como idioma atual da documentação de produto; traduções somente quando houver origem e manutenção claramente identificadas. Documentos técnicos upstream em inglês podem permanecer em inglês se sua natureza estiver explícita.

### 4.2. Taxonomia documental sugerida

Usar a estrutura existente como ponto de partida, evitando uma migração grande obrigatória:

```text
README.md                         entrada do produto
positronic/docs/
  README.md                       mapa por público, estado e tipo
  architecture/                   visão atual, limites e contratos
  capabilities/                   referência gerada e páginas manuais identificadas
  guides/                         procedimentos mantidos, separados por ambiente
  reference/                      CLI/API/configuração e glossário; upstream identificado
  decisions/                      ADRs com status e supersessão
  plans/                          somente trabalho ativo no índice principal
    closed/  deprecated/          registros históricos com status explícito
  issues/                         problemas e links para fontes de execução
  reports/                        análises e evidências datadas
  research/                       pesquisas e referência externa
```

Esta árvore é um **destino lógico**, não um comando para mover arquivos. O material `TUIs/` deve ser classificado entre referência de interface, design histórico e planos; o material em `docs/` da raiz precisa de índice cruzado ou migração cuidadosamente mapeada. Decidir se runbooks de Docker e nativo ficam em guias separados, com pré-requisitos e verificação de identidade do deployment; preservar o runbook OCI enquanto houver instalações pertinentes. Referências geradas devem declarar gerador, inputs e comando, e ser alteradas na origem.

Cada documento mantido deve informar público, finalidade, fonte de autoridade, data ou versão aplicável e limites de ambiente quando relevante. Para histórico, cabeçalho de estado e link atual bastam; não transformar registros imutáveis em manuais reescritos. O índice de planos deve listar somente planos efetivamente ativos como ativos e apontar encerramentos administrativos com pendências remanescentes.

### 4.3. Organização lógica do código e suporte

Manter uma raiz de workspaces e lock, com inventário navegável por função:

1. **Aplicação e composição:** entrada atual `packages/opencode`, servidor, TUI e composição do runtime.
2. **Contratos e infraestrutura comuns:** schema, core, protocol, client, server, adapters, plataforma, providers e geração, respeitando a direção de dependências existente.
3. **Capacidades Positronic:** `packages/positronic-*`, com contratos, testes e README por capacidade.
4. **Superfícies opcionais/herdadas:** app, desktop, web, console, integrações e SDKs, com suporte declarado somente após inventário de consumidores.
5. **Empacotamento e operação:** `positronic/build`, `runtime`, `share`, `systemd`, `compose`, scripts e testes correspondentes.
6. **Procedência:** `positronic/upstream` e `vendor/opencode`, sem confundir metadados upstream com todo o código incorporado.

A classificação acima é uma hipótese de navegação, não comprovação de independência entre pacotes. Um mapa por componente deve registrar nome, responsabilidade, pontos de entrada, consumidores diretos e transitivos, artefatos, testes, estado de suporte e origem. Em especial, preservar `opencode serve` como autoridade enquanto o contrato vigente não mudar, e não anunciar clientes herdados como suportados sem validação.

## 5. Matriz de tratamento recomendada

| Alvo | Tratamento sugerido | Pré-condição para execução |
|---|---|---|
| README raiz e `positronic/README.md` | Reescrever e reduzir duplicações; substituir comandos específicos da máquina por links corretos. | Conferir planos, ADRs e evidências; não afirmar deployment atual sem inspeção. |
| `README.br.md` e demais traduções | Classificar como upstream, substituir por traduções do produto ou retirar. | Inventariar cada arquivo, links e catálogo; preservar origem/licença. |
| `SECURITY.md` e `CONTRIBUTING.md` | Adaptar ao produto e ao fluxo do owner. | Definir canal de segurança real e limites técnicos; catálogo quando aplicável. |
| `CONTEXT.md` | Revisar e integrar ao glossário/arquitetura de sessão. | Confrontar com código, instruções e consumidores; manter termos contratuais. |
| `packages/docs/` | Triar starter e eventual site; remover apenas o comprovadamente inútil. | Verificar build, publicação, licenças e consumidores; decidir se haverá site documental. |
| `docs/` raiz e `positronic/docs/` | Unificar navegação; mover somente quando houver benefício. | Mapear links, evidências, scripts e histórico. |
| `docs/capabilities/` | Atualizar o texto desatualizado na fonte e regenerar; distinguir gerado de manual. | Executar gerador e check correspondentes. |
| `positronic/docs/plans/` e ADRs | Reconciliar índice, status e supersessões; preservar registros. | Verificar issues e decisões vigentes; não alterar resultados históricos. |
| `positronic/scripts`, `runtime`, `share`, `build`, `systemd`, `compose`, `tests` | Criar inventário e só depois reorganizar por coesão. | Mapear paths em build, instalador, release, fixtures e recuperação. |
| Workspaces de app/web/desktop/console e assets | Declarar status de suporte e avaliar eliminação por conjunto. | Grafo de dependências, consumidor, licença, geração e checks de build; sem inferir pelo nome. |
| `vendor/opencode`, catálogo e patches de dependências | Preservar e explicar responsabilidade. | Alterações somente junto da procedência, catálogo e validação correspondentes. |
| `install`, `nix/`, `flake.nix`, `infra/`, `github/`, `script/`, `scripts/`, `artifacts/`, `specs/`, `sdks/`, `perf/` | Inventariar origem, uso, publicação e manutenção; decidir caso a caso. | Conferir CI, imports, releases, fluxos de recuperação e licenças antes de remoção. |

## 6. Sequência de execução sugerida

**Etapa 0 — linha de base.** Registrar commit, `git status`, artefatos e lista de caminhos gerenciados; classificar documentação e workspaces em planilha versionada ou índice conciso. Não inspecionar nem alterar HOME para resolver uma questão editorial. Critério: cada lote futuro tem escopo e consumidores identificados.

**Etapa 1 — confiança dos pontos de entrada.** Corrigir README, README de `positronic/`, segurança e contribuição; fazer triagem inicial das traduções. Separar instruções de produto de registros locais. Critério: nenhuma entrada apresenta comandos de instalação upstream como sendo Positronic nem um estado histórico como estado corrente; canal de segurança não inventado.

**Etapa 2 — fonte única e navegação.** Reconciliar índice de planos, arquitetura, índices e texto gerado de capabilities; separar estado pretendido, checkout e evidência instalada. Adicionar links e avisos históricos onde necessário. Critério: para cada tema principal existe um destino atual e os encerramentos administrativos mantêm suas limitações.

**Etapa 3 — triagem do legado documental.** Classificar READMEs de pacotes, starter Mintlify, exemplos, material de UI e documentação upstream. Arquivar ou remover em lotes pequenos somente depois de mapear referências, catálogo e atribuição. Critério: arquivos mantidos têm propósito; links internos e checks afetados passam.

**Etapa 4 — inventário técnico.** Construir mapa de workspaces, comandos e artefatos para build nativo/OCI, teste, SDK e recovery. Determinar o status de cada superfície herdada; identificar scripts que podem ser consolidados ou retirados. Critério: cada candidato a remoção tem prova de consumidores e uma decisão, e os cenários suportados são preservados.

**Etapa 5 — mudança estrutural opcional.** Se a evidência mostrar ganho real, executar migrações pequenas e reversíveis por família, inclusive paths, imports, geradores, catálogo, ADR e testes de contratos afetados. Renomeações públicas ou mudanças de persistência/autoridade exigem plano de compatibilidade separado. Critério: builds e regressões pertinentes aprovados e recuperação preservada.

As etapas podem ser divididas em commits independentes. Não há necessidade de esperar uma reorganização física para corrigir instruções enganosas. A sequência proposta não altera a ordem técnica de planos de runtime ou MCP nem implica qualificação ou deployment.

## 7. Critérios de validação e riscos

- **Editorial:** revisar links relativos e âncoras alterados, diferenciar produto/upstream e conferir comandos e status contra fontes relevantes. Não executar comandos de instalação em documentação apenas para validar texto.
- **Gerado:** alterar o gerador ou fonte de dados, regenerar e executar `bun run docs:capabilities:check` quando aplicável; preservar o Bun 1.4.2 do projeto.
- **Catálogo:** para arquivos gerenciados, atualizar família/ADR apropriada, regenerar e executar `positronic-fork.py verify`; usar replay quando exigido pelo delta. Conferir links após movimentos.
- **Código/build:** testar a partir dos diretórios dos pacotes e executar checks de arquitetura, typecheck, testes e builds proporcionais aos consumidores afetados. Um teste documental não comprova runtime, e uma release antiga não comprova o checkout novo.
- **Operação e dados:** preservar contratos `opencode serve`, HOME, credenciais, lock, persistência, Docker MCP e recuperação. Estado de implantação deve ser verificado ao vivo antes de qualquer operação; este relatório não autoriza instalação, restart ou migração.
- **Procedência:** preservar avisos de copyright/licença e origem por SHA; verificar material incluído em distribuição, não apenas a licença da raiz.

Riscos centrais: remover componente transitivo aparentemente herdado; quebrar replay ou links ao mover caminhos; publicar instruções de instalação que ainda não foram qualificadas; apagar evidência que registra pendências; misturar o estado de uma instalação específica com o contrato do produto; ou introduzir uma incompatibilidade ao renomear identidades públicas. A mitigação é classificação, rastreio de consumidores e mudanças pequenas com checks pertinentes.

## 8. Decisões a tomar antes da execução

1. Qual canal real receberá relatos de segurança e qual será o escopo público de suporte?
2. Quais superfícies além do agente nativo/TUI e MCPs o produto pretende manter: web, desktop, SDKs, integrações e distribuição?
3. O produto terá documentação publicada e traduções mantidas? Caso contrário, manter como referência interna ou retirar exemplos após triagem.
4. Qual a política de compatibilidade para nomes `opencode`, pacotes `@opencode-ai`, CLI, APIs e dados persistidos? Até uma decisão específica, preservá-los.
5. Onde será mantido o inventário de componentes e qual conjunto de documentação será normativo para usuários, operadores e desenvolvedores?

Essas escolhas não bloqueiam o diagnóstico nem a identificação e correção futura de textos inequivocamente enganosos. Nenhuma remoção, renomeação ou mudança operacional foi executada nesta avaliação.
