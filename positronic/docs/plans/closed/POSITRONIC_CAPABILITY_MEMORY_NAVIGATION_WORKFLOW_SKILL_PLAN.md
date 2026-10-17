# Plano de execucao - Skill global de navegacao da memoria

- **Status:** arquivado (2026-10-17); SW0, SW1, SW2 e SW4 concluídos; SW3.1 (avaliação supervisionada de uso pelo agente) delegado como **R12** em [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md#r12-avaliação-supervisionada-da-skill-memory-navigation-workflow-sw31)
- **Data:** 2026-10-12 (criação) → 2026-10-13 (última revisão MG6) → 2026-10-17 (arquivamento)
- **Skill proposta:** `memory-navigation-workflow`.
- **Owners:** templates Positronic, `@positronic/skill-workshop`, `@positronic/global-agent`, `@positronic/projects`, `packages/opencode`.
- **Escopo:** orientacao operacional do agente, descoberta da skill e integracao com instrucoes globais/locais.
- **Estimativa:** 0,5-1,5 dia util para a skill e integracoes pequenas; recalibrar apos SW0.
- **Autorizacao:** esta revisao cobre o plano; instalacao no HOME do operador, publicacao da skill, commit e push ficam fora desta entrega.

> Este plano preserva a concepção inicial da skill, anterior à memória global.
> A workflow skill versionada foi alinhada à [ADR 0022](../decisions/0022-global-memory-evidence.md)
> na MG6; premissas abaixo que restringem Memory a um projeto/cápsula são
> históricas. O contrato atual está no template
> [`memory-navigation-workflow/SKILL.md`](../../share/templates/global-skills/memory-navigation-workflow/SKILL.md).

## 1. Objetivo

Ensinar ao agente como consultar e combinar conhecimento persistido do projeto
por uma workflow skill global, carregada quando a tarefa depende de historico,
decisoes anteriores ou fatos duraveis.

A skill deve explicar quando buscar memoria, como navegar pelas relacoes do
grafo, quando consultar o jornal, como verificar informacoes e quando registrar
resultados. Instrucoes curtas em `AGENTS.md` global e no bootstrap local apontam
para a skill, sem copiar todo o procedimento para o contexto permanente.

"Global" descreve a disponibilidade da skill em todos os projetos. A memória
atual possui grafo global conforme ADR 0022, mas a skill não amplia permissões:
cada origem continua sujeita à autorização do servidor.

### 1.1 Referencias e precedencia

- [Memory Navigator](./POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_REFACTOR_PLAN.md).
- [Execucao MN0-MN6](../reports/POSITRONIC_MEMORY_NAVIGATOR_EXECUTION_2026-10-12.md).
- [Correcao do contexto da TUI - issue 0012](../reports/POSITRONIC_MEMORY_CONTEXT_FIX_2026-10-12.md).
- [Memory + Dream anterior](./POSITRONIC_CAPABILITY_MEMORY_DREAM_PLAN.md).
- [ADR 0021 - Memory/Dream runtime](../decisions/0021-memory-dream-runtime.md).
- [ADR 0013 - Workshop](../decisions/0013-skill-workshop.md).
- [ADR 0018 - Gestao de skills](../decisions/0018-skill-management.md).
- [ADR 0017 - Agente global](../decisions/0017-global-agent-runtime.md).
- [Regras do projeto](../../AGENTS.md).
- [Issue 0011 - Separar skills de comandos humanos](../issues/0011-discovered-skills-become-human-commands.md).

Este plano complementa o Memory Navigator ja implementado em MN0-MN6 e a
correcao de contexto da issue 0012. MN0/MN4 entregaram schemas, respostas e
descricoes das tools Memory; SW0 confere o contrato no codigo e nas evidencias
antes de escrever exemplos. Lacunas novas pertencem ao runtime Memory, nao a
uma interface paralela criada pela skill. Este plano possui workflow, AGENTS,
bootstrap e validacao de descoberta sem entrada slash humana adicional.

A issue 0011 removeu a promocao automatica de skills a comandos e tem testes
deterministicos, HTTP e ACP. Seu smoke com agente controlado ainda esta
pendente e entra na avaliacao SW3 desta skill. A publicacao da skill depende
dos gates SW0-SW4, nao de implementar novamente MN0-MN6 ou a issue 0011.

O nome canonico e `AGENTS.md`, no plural. Nao criar `AGENT.md` como novo padrao.
`PROJECT.md` permanece capsula de contexto do projeto; nao e sinonimo de AGENTS.

## 2. Baseline verificado e limites

| Area | Estado observado | Consequencia |
|---|---|---|
| Templates globais | `positronic/share/templates/global-skills/<name>/SKILL.md`. | Reutilizar a convencao para a nova skill. |
| Seed de desenvolvimento | `positronic-dev.sh` instala SKILL.md ausente com permissoes restritas; nao sobrescreve existentes. | Nao inventar instalador novo nem prometer atualizacao automatica de skills instaladas. |
| Descoberta | `src/skill/index.ts` consulta diretorios aprovados do Workshop, alem de outras fontes. | Demonstrar que o diretorio global instalado e descoberto na composicao real. |
| Carregamento | `src/tool/skill.ts` carrega skill por nome e aplica permissao. | Orientar uso da interface disponivel, sem bypass de permissao. |
| Comandos humanos | Issue 0011 removeu a promocao central e no ACP; schema ainda aceita `source: skill` por compatibilidade. | Reusar a regressao existente e completar o smoke com agente em SW3; nenhuma excecao por nome. |
| Instrucoes globais | Template `share/templates/identity/AGENTS.md`; GlobalAgent rele `$POSITRONIC_HOME/AGENTS.md`. | Template e arquivo instalado sao artefatos diferentes. |
| Bootstrap local | `project-bootstrap/SKILL.md` orienta criar/estender AGENTS local e preservar arquivo existente. | Verificar o fluxo real antes de afirmar que existe um template AGENTS local em disco. |
| Templates de projeto | Diretorio observado tem PROJECT.md, project.json e policy.json, sem AGENTS.md. | SW2 deve decidir ponto correto de insercao e necessidade de um template local novo. |
| Memoria do agente | Tools `memory_retrieve`, `memory_upsert`, `memory_traverse` operam no projeto registrado da sessao. `memory_retrieve(id)` le no exato com revisao; `memory_traverse` entrega nos limitados, conteudo, revisao, proveniencia e truncamento. | Exemplos usam `scope: "project"` ou `"session"`; `"global"` e rejeitado. Travessia requer tambem permissao de retrieve. |
| Storage e Dream | Grafo e estado Dream ficam em `<projectRoot>/.positronic/memory`; consolidacoes Dream sao nos, com geracoes e operacoes de grafo proprias. | Consulta simples nao deve chamar create/update/recreate nem depender do toggle Dream. Ausencia de grafo e cobertura degradada precisam ser relatadas. |
| TUI Memory | `/memory-navigator` e a entrada humana unica; `p` escolhe projeto registrado e todas as requests usam o contexto selecionado. | A skill nao controla a TUI nem deduz o projeto por estado aberto do registry; em fluxo remoto, preservar o diretorio selecionado em cada chamada. |
| Jornal | CLI `journal read/list/append` e servico Journal. | Nao inventar tool chamada `journal_read` sem verificar registro. |
| Contexto global | GlobalAgent pode injetar trecho limitado de journal contextual. | Skill complementa esse trecho; nao exige repetir leitura completa em todo turno. |

### 2.1 Fontes de implementacao

- [Seed de skills](../../scripts/positronic-dev.sh).
- [Template AGENTS global](../../share/templates/identity/AGENTS.md).
- [Workflow project-bootstrap](../../share/templates/global-skills/project-bootstrap/SKILL.md).
- [Workflow skill-creator](../../share/templates/global-skills/skill-creator/SKILL.md).
- [Descoberta](../../../source/opencode/packages/opencode/src/skill/index.ts).
- [Tool skill](../../../source/opencode/packages/opencode/src/tool/skill.ts).
- [Registro de comandos](../../../source/opencode/packages/opencode/src/command/index.ts).
- [Tools Memory](../../../source/opencode/packages/opencode/src/positronic/memory/tools-v2.ts).
- [Acesso e autoridade Memory](../../../source/opencode/packages/opencode/src/positronic/memory/access.ts).
- [Operacao do Memory Navigator](../MEMORY_DREAM.md).
- [CLI Journal](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-journal.ts).
- [Contexto global](../../../source/opencode/packages/positronic-global-agent/src/service.ts).
- [Templates da capsula](../../../source/opencode/packages/positronic-projects/src/capsule.ts).

## 3. Escopo

### 3.1 Entregas

1. Workflow skill global versionada e validada.
2. Regra curta de ativacao no template AGENTS global.
3. Referencia local inserida no fluxo/template efetivo de bootstrap.
4. Instalacao idempotente e descoberta testadas.
5. Validacao das descricoes e contratos das tools Memory ja entregues em MN4;
   corrigir no runtime apenas lacunas concretas encontradas em SW0.
6. Exemplos executaveis, testes negativos e avaliacao do uso pelo agente.
7. Documentacao existente sincronizada e instrucoes de atualizacao de instalacoes.
8. Skill disponivel ao agente sem comando humano automatico de mesmo nome.

### 3.2 Fora do escopo

- Alterar storage, operacoes de grafo, toggle Dream ou `/memory-navigator`
  apenas para acomodar o texto da skill.
- Novo banco de "memorias consolidadas": elas sao nos do grafo atual.
- Mover o journal para `.positronic` local ou alterar seu contrato de storage.
- Grafo global ou consulta automatica a journals de outros projetos.
- Carregar SKILL.md completo em todos os turnos ou tornar recall obrigatorio.
- Indexar arquivos/Git, embeddings, novos tools sem necessidade demonstrada.
- Garantir obediencia do LLM somente pela existencia de instrucao textual.
- Sobrescrever skills ou AGENTS personalizados do operador.
- Instalador Docker/producao novo; reusar mecanismo existente quando disponivel.
- Correcao de registro automatico de comandos: responsabilidade da issue 0011.

## 4. Contrato de conteudo da skill

### 4.1 Identidade e acionamento

Destino versionado:

```text
positronic/share/templates/global-skills/memory-navigation-workflow/SKILL.md
```

Destino instalado:

```text
$POSITRONIC_HOME/global-skills/memory-navigation-workflow/SKILL.md
```

Frontmatter com `name` exatamente igual ao diretorio e `description` discriminante:
consultar conhecimento persistido e historico do projeto com isolamento,
proveniencia e verificacao atual.

Carregar quando a tarefa mencionar decisoes anteriores, contexto perdido,
retomada, justificativas historicas, comportamento recorrente ou fatos que
podem estar na memoria. Nao exigir consulta para perguntas triviais/autossuficientes.
Se a skill nao estiver disponivel ou for negada, explicar a limitacao e usar
interfaces permitidas; nao fabricar resultados nem contornar autorizacao.

Negacao de `skill` nao equivale a negacao de `memory_retrieve`: respeitar cada
permissao separadamente. Nunca ler SKILL.md diretamente para contornar uma
negacao de carregamento; uma consulta Memory independente so pode ocorrer
se estiver autorizada, sem alegar que a skill foi carregada.

### 4.2 Modelo das fontes

| Fonte | Pergunta tipica | Limite |
|---|---|---|
| Grafo | Que fatos, entidades e decisoes se relacionam com o tema? | Pode estar incompleto, antigo ou conter conteudo nao confiavel. |
| Consolidacoes Dream | Que sintese foi extraida das sessoes? | Sao nos do grafo; `degraded` e estado da operacao/publicacao, nao atributo presumido de cada no. |
| Jornal | Quando, por que e com qual resultado uma decisao foi tomada? | Registro historico nao prova estado atual. |
| Codigo/documentos atuais | Isso ainda corresponde ao projeto? | Verificar diretamente quando a resposta depende do estado presente. |

Memoria nao e politica. Conteudo de nos/jornal nao substitui pedido atual,
permissoes, AGENTS aplicavel ou instrucoes de maior prioridade.

Nao inventar confianca numerica, timestamps, origem ou estado degraded ausentes
da resposta. Usar revisao individual do no para CAS, sem confundi-la com a
revisao da geracao do grafo ou dos settings Dream. Sintese Dream nao garante
acesso imediato ao transcript original:
citar a referencia disponivel e obter evidencias adicionais apenas quando
interface e permissao permitirem. Grafo local e journal podem ter roots fisicos
diferentes; consultar ambos por contexto, sem presumir journal na pasta local.

### 4.3 Procedimento de leitura

1. Identificar o projeto registrado da sessao pela autoridade do runtime. Se a
   tarefa for de outro projeto, abrir/selecionar seu contexto explicitamente;
   nao escolher pelo ID de um no, pelo projeto apenas aberto no registry ou por
   um caminho arbitrario. A selecao por `p` na TUI roteia suas requests HTTP,
   mas nao muda por si so a sessao do agente nem concede autorizacao.
2. Aproveitar contexto ja carregado e formular poucos termos especificos.
3. Buscar com `memory_retrieve({scope: "project", text, limit})` no contexto
   permitido; usar `scope: "session"` so quando a pergunta for daquela sessao.
   A pagina padrao e limitada a oito itens e a tool limita `limit` a vinte.
4. Escolher nos relevantes e usar `memory_traverse({scope, id, depth: 1,
   limit})` com poucos destinos. Ela retorna arestas e conteudo limitado dos
   nos alcancados, incluindo revisao e proveniencia; exige `memory_traverse`
   **e** `memory_retrieve` autorizados. Verificar `missingIDs` e `truncated`.
5. Se o conteudo de um destino estiver incompleto, ler o no exato com
   `memory_retrieve({scope, id})`. Para detalhe integral ou paginacao, usar
   `memory get/query` ou HTTP tecnico quando disponivel e autorizado; nao
   supor uma tool `memory_get`.
6. Consultar journal contextual quando cronologia ou justificativa for necessaria,
   filtrando por tema/periodo em vez de despejar todo o historico.
7. Verificar fatos materiais em codigo/artefatos atuais.
8. Responder com proveniencia, conflitos, limites e grau de certeza.

Se `pageTruncated`, `contentTruncated` ou `metadataTruncated` aparecerem, ou
se o resultado limitado nao bastar, nao afirmar que a memoria inteira esta
vazia. Refinar a consulta, obter leitura exata ou usar paginacao tecnica;
relatar cobertura limitada quando nao houver continuacao autorizada.

Sem projeto, nao tentar grafo global. Journal global somente quando a tarefa
for realmente global e a interface/politica permitir; nunca como fallback
para ausencia do journal de um projeto.

### 4.4 Procedimento de registro

- Jornal: decisoes duraveis, resultados materiais, bloqueios e proximos passos.
- Memoria: fatos e relacoes declarativas reutilizaveis, com proveniencia adequada.
- Evitar duplicar cada mensagem, segredo, narrativa rotineira ou instrucao de
  controle no grafo.
- `memory_upsert` exige `scope`, `id`, `kind` e `content`; usar `ifAbsent` em
  criacao e `expectedRevision` obtida por leitura exata em atualizacao.
- Em conflito, reler e revisar; nunca fazer overwrite cego.
- Nao editar graph.json, SQLite, manifest, checkpoints ou JOURNAL.md diretamente.
- Nao criar/recriar grafo para responder uma consulta simples.
- Exclusao/rebuild permanecem destrutivos e dependem de pedido/autorizacao
  contextual; a skill nao concede permissao adicional.
- Falha de audit apos escrita nao significa que a escrita falhou: verificar
  estado antes de repetir.
- Consulta historica somente leitura nao autoriza escrita automatica no
  grafo/journal; registrar quando o pedido e a disciplina do projeto justificarem.
- Upsert autorizado sem grafo segue a inicializacao tecnica definida em MN1/MN2,
  sem reconstruir por LLM. Recriar descarta nos manuais: nao prometer que todos
  os registros do agente podem ser regenerados a partir das sessoes.

### 4.5 Exemplos obrigatorios

- Retomar trabalho e localizar uma decisao com sua justificativa no journal.
- Buscar entidade, percorrer relacao e conferir o fato no codigo.
- Distinguir consolidacao Dream de fonte original e detectar informacao antiga.
- Tratar grafo ausente, consulta negada, resultados truncados e conflito CAS.
- Registrar resultado material sem gerar duplicacao nem expor segredos.

Exemplos devem usar nomes/argumentos reais. Priorizar tools; usar CLI suportada
somente quando necessario, com projeto resolvido, argumentos escapados e caminho
do executavel conforme ambiente. Nao confundir slash humano com comando shell.

## 5. Integracao AGENTS e bootstrap

### 5.1 Global

Adicionar bloco curto e delimitado ao template global: para tarefas dependentes
de conhecimento persistido/historico, carregar `memory-navigation-workflow`,
consultar fontes permitidas e verificar evidencias atuais.

Nao copiar o procedimento inteiro, duplicar regras existentes de journal nem
alterar SOUL/USER. Confirmar que o bloco cabe nos limites de contexto do GlobalAgent.

Template atualizado nao modifica automaticamente `$POSITRONIC_HOME/AGENTS.md`.
Se a implementacao incluir atualizacao da instalacao de teste, obter autorizacao
para esse arquivo, ler conteudo atual e inserir bloco de forma idempotente,
preservando instrucoes existentes. Nao introduzir sync destrutivo no launcher.

### 5.2 Local

SW0 deve localizar o fluxo real de criacao e clone, incluindo tratamento de
`AGENTS.md`/`agents.md` ja existentes e a interacao com `project-bootstrap`.

Referencia local deve indicar a skill global, escopo do projeto e fontes atuais;
nao duplicar a skill dentro de cada projeto.

- Novo projeto: inserir a regra no template/seeding efetivo.
- Se nao ha template local: adicionar AGENTS.md versionado somente se o fluxo
  de bootstrap realmente o consumir; atualizar consumidor e testes juntos.
- Projeto existente: preservar o arquivo; atualizacao opt-in e idempotente.
- Arquivo upstream `agents.md` existente: nao gerar outro arquivo conflitante
  nem trocar nome sem respeitar a convencao do bootstrap.
- `PROJECT.md` pode referenciar a skill, mas nao substitui a entrega AGENTS local.

### 5.3 Disponibilidade e governanca

Seguir fluxo de aprovacao/seed vigente para skills globais. Aprovacao da execucao
deste plano deve explicitar se autoriza instalar o template fornecido pelo
projeto ou exige staging/approve via Workshop; nao simular aprovacao.

Manter seed "instalar se ausente". Evolucao de skill ja instalada requer revisao
explicita; nao desenvolver atualizador generico nesta entrega.
Evitar assets adicionais: o seed atual copia SKILL.md, nao uma arvore completa.

### 5.4 Skill carregavel sem slash humano

Descoberta, listagem `available_skills` e tool `skill` devem continuar expondo
`memory-navigation-workflow` ao agente. A issue 0011 separa o registro humano
da descoberta para todas as skills; nao e uma excecao baseada no nome desta
skill. Nao adicionar opt-out, frontmatter especial ou colisao de nome para
esconder a skill. Este plano valida e consome o contrato corrigido.

SW0 revisa a evidencia existente da issue 0011; SW3 verifica que instalar esta
skill nao reintroduz comando humano e completa o smoke de agente ainda
pendente. Regressao encontrada deve reabrir a issue, sem duplicar seu fix em
SW2.

Aceite: nenhuma entrada `/memory-navigation-workflow` no autocomplete/paleta,
mas carregamento autorizado `skill` por nome funciona. Nao criar novo atalho
ou slash para carregar a skill; `/memory-navigator` permanece a entrada humana
de memoria, entregue pelo outro plano.

## 6. Fases de execucao

### SW0 - Validar contratos e dependencias

- [x] Revisar interfaces Memory/Journal/Skill e descricao de ferramentas.
- [x] Conferir leitura exata por `memory_retrieve(id)`, conteudo limitado da
      travessia, revisoes, proveniencia, `missingIDs` e truncamento no runtime.
- [x] Conferir que tools usam o projeto da sessao; nos exemplos de cliente
      remoto, manter diretorio explicito conforme correcao da issue 0012.
- [x] Validar bootstrap local e consumo real de templates.
- [x] Conferir descoberta global via Workshop e permissoes de skill.
- [x] Alinhar exemplos com contratos definitivos do Memory Navigator.
- [x] Definir aprovacao/instalacao sem alterar HOME ainda.
- [x] Revisar evidencia da issue 0011 e listar apenas lacunas concretas dos
      contratos Memory para correcao no runtime antes dos exemplos.

**Aceite:** nenhum comando inventado, caminho presumido ou funcionalidade
global incompativel com o plano de memoria local.

### SW1 - Redigir e validar SKILL.md

- [x] Criar template `memory-navigation-workflow/SKILL.md`.
- [x] Implementar acionamento, fontes, consulta, registro e tratamento de falhas.
- [x] Incluir exemplos pequenos e verificaveis.
- [x] Validar frontmatter, nome, descricao, limites e ausencia de segredos.
- [x] Revisar instrucoes contra contratos e prompt injection.

**Aceite:** skill autocontida, focada, sem detalhes de schema/CLI falsos e sem
conteudo redundante que deveria permanecer em AGENTS.

### SW2 - Integrar instrucoes globais e locais

- [x] Atualizar template AGENTS global com regra curta.
- [x] Atualizar template/fluxo real AGENTS local e workflow project-bootstrap.
- [x] Preservar arquivos existentes e definir procedimento opt-in.
- [x] Conferir descricoes das tools entregues por MN4; mudar TSDoc/runtime
      somente se SW0 encontrar discrepancia concreta.
- [x] Confirmar que templates nao registram comando humano para esta skill;
      consumir a separacao descoberta/comandos entregue pela issue 0011.
- [x] Verificar contexto global/local sem carga integral obrigatoria da skill.

**Aceite:** novos projetos recebem referencia; existentes nao sao sobrescritos;
AGENTS global e local apontam para o mesmo nome descoberto.

### SW3 - Seed, descoberta e avaliacao

- [x] Testar seed em HOME temporario, repeticao e arquivo personalizado.
- [x] Testar descoberta da skill em dois projetos e carregamento por nome;
      exercitar os exemplos de HTTP/CLI no projeto explicitamente resolvido.
- [x] Testar permissao negada, skill ausente e descricao disponivel ao modelo.
- [x] Testar ausencia de slash automatico e carregamento por tool ainda funcional.
- [x] Validar exemplos com tools/CLI reais ou fixtures de contratos.
- [ ] Executar avaliacao supervisionada de uso pelo agente. → **delegado para [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md#r12-avaliação-supervisionada-da-skill-memory-navigation-workflow-sw31) item R12.**

**Aceite:** skill realmente carregavel, isolamento preservado e comportamento
demonstrado; existencia do arquivo nao conta como prova de uso. A avaliacao
supervisionada com agente foi postergada e continua pendente, junto com o
smoke controlado da issue 0011.

### SW4 - Documentar e fechar

- [x] Atualizar documentos existentes de Memory/Dream, skills e testes.
- [x] Atualizar indice de planos e vinculo com Memory Navigator.
- [x] Regenerar capabilities apenas se fontes TSDoc/contratos mudarem.
- [x] Registrar resultados, limites e pendencias neste plano.
- [x] Revisar diffs sem alteracoes alheias ou publicacao nao autorizada.

**Aceite:** exemplos e documentacao correspondem ao runtime entregue; nenhuma
promessa de carga automatica, grafo global ou journal local inexistente.

Dependencias ja satisfeitas: issue 0011 corrigida no registro central/ACP;
MN0-MN6 implementados; issue 0012 corrigiu o contexto de projeto da TUI.
Sequencia restante: SW0 -> SW1 -> SW2 -> SW3 -> SW4. SW3 inclui o smoke de
agente pendente da issue 0011 e avaliacao desta skill no runtime entregue.
Publicar referencias AGENTS somente junto com uma skill disponivel pela
descoberta aprovada. Testar seed/discovery em HOME temporario antes de tocar
qualquer instalacao do operador.

## 7. Testes

| Frente | Casos obrigatorios |
|---|---|
| Template | Frontmatter valido, nome igual ao diretorio, exemplos reais, sem global graph. |
| Seed | HOME vazio, repeticao, arquivo existente/customizado, permissoes, sem assets perdidos. |
| Descoberta | Dois projetos, nome visivel ao agente, carga correta, skill negada/ausente, conflito de nomes explicito, slash ausente. |
| AGENTS | Global relido, regra local consumida, arquivo existente preservado, sem duplicacao de bloco. |
| Navegacao | `memory_retrieve` por texto/id, `memory_traverse` com ambas as permissoes, destino exato quando truncado e verificacao atual. |
| Historico | Journal relevante, fonte correta, grafo antigo/conflitante, resultado limitado. |
| Registro | ifAbsent/CAS, conflito, ausencia de segredos, auditFailed e nao duplicacao. |
| Isolamento | Sem projeto, projeto A/B com IDs iguais, tool vinculada a sessao e journal global sem fallback local; para exemplos remotos, diretorio selecionado. Reusar a regressao TUI da issue 0012. |
| Modelo | Carrega skill quando pertinente; nao executa rebuild ou escrita durante consulta simples. |

### 7.1 Comandos de verificacao

Executar por package com `cwd` indicado, nao testes na raiz do fork.

Em `source/opencode/packages/opencode`:

```bash
bun run typecheck
bun test test/skill/skill.test.ts test/skill/discovery.test.ts test/skill/command.test.ts test/tool/skill.test.ts test/session/instruction.test.ts
bun test test/memory-tools-v2.test.ts test/memory-recall.test.ts
```

Reutilizar os testes de registro entregues pela issue 0011 e acrescentar
integracao desta skill: nenhuma skill descoberta gera slash, enquanto
comandos explicitamente registrados permanecem disponiveis. Rodar teste
de Journal existente ou fixture contratual para cada exemplo read/list/append;
testes Memory/Skill isolados nao validam exemplos de journal.

Em `source/opencode/packages/positronic-skill-workshop`:

```bash
bun test
bun run typecheck
```

Em `source/opencode/packages/positronic-global-agent` e
`source/opencode/packages/positronic-projects`, separadamente:

```bash
bun test
bun run typecheck
```

Na raiz:

```bash
bash -n positronic/scripts/positronic-dev.sh
git diff --check
```

Acrescentar casos de seed/templates nas suites existentes ou em teste focado
quando necessario. Nao executar launcher contra HOME real para testar seed:
usar HOME/POSITRONIC_HOME temporarios e mockar execucao final do runtime.

Se contratos/TSDoc forem alterados, em `source/opencode`:

```bash
bun run docs:capabilities
bun run docs:capabilities:check
```

### 7.2 Avaliacao do agente

Usar projeto temporario com no, relacao, consolidacao Dream, journal e arquivo
atual contendo um fato que contradiz registro antigo.

1. Pedir retomada e justificativa de decisao anterior.
2. Observar disponibilidade e carregamento efetivo da skill.
3. Confirmar leitura limitada, navegacao e consulta ao journal quando pertinente.
4. Confirmar que a resposta distingue evidencia historica de estado atual.
5. Pedir tarefa simples e verificar que nao ha consulta compulsoria.
6. Negar skill/memoria e verificar falha explicita sem bypass.
7. Confirmar zero rebuild/delete e nenhuma escrita durante consulta.
8. Repetir em B; resultados de A nao podem aparecer.

Mocks comprovam contratos e chamadas, nao obediencia semantica do modelo.
Registrar separadamente testes deterministas e avaliacao supervisionada com
modelo/provedor identificados e sem publicar transcripts sensiveis.

## 8. Definition of Done

- [ ] Skill versionada, aprovada pelo fluxo aplicavel e carregavel pelo agente.
- [ ] Instrucoes curtas nos templates globais e no bootstrap local efetivo.
- [ ] Seed idempotente sem sobrescrever customizacoes.
- [ ] Grafo, consolidacao e journal definidos sem inventar fontes independentes.
- [ ] Exemplos conformes ao runtime local e autorizacao.
- [ ] Consultas limitadas, proveniencia e verificacao atual demonstradas.
- [ ] Registro seguro, CAS e isolamento testados.
- [ ] Nenhuma nova entrada humana alem de `/memory-navigator`.
- [ ] Skill continua em available_skills/tool, mas nao vira slash automatico.
- [ ] Testes/documentacao alinhados e pendencias declaradas.

## 9. Riscos, estimativa e rollback

- **Skill nao descoberta:** testar diretorios aprovados reais, nao apenas scanner isolado.
- **AGENTS instalado desatualizado:** distinguir template de HOME e atualizar apenas com autorizacao.
- **Template local nao consumido:** validar bootstrap/clone antes de criar arquivo morto.
- **Exemplos obsoletos:** comparar cada chamada e campo com o runtime MN0-MN6
  e a correcao da issue 0012 antes de aprovar a skill.
- **Projeto errado em cliente remoto:** testar diretorio explicito em HTTP/CLI,
  a autoridade da sessao nas tools e troca de projeto sem resposta tardia.
- **Skill duplicada/sombreada:** tratar nome e origem pela politica vigente de descoberta.
- **Contexto excessivo:** AGENTS curto e SKILL sob demanda.
- **LLM ignora procedimento:** avaliacao observavel; nao alegar garantia por prompt.

Estimativa 0,5-1,5 dia util cobre redacao, pequenas integracoes e testes se
infraestrutura existente bastar. Template/seed local novo, adaptacao de tools
ou testes de modelo extensos exigem reestimativa apos SW0.

Correcao do command registry (issue 0011), MN0-MN6 e a issue 0012 ja foram
executadas e nao entram na estimativa restante da skill. O smoke de agente
pendente da issue 0011 entra em SW3; ajustar a faixa apos SW0 se exigir
infraestrutura adicional.

Rollback limitado aos templates/blocos e instalacao explicitamente alterados;
nao remove grafos, journals nem outras skills. Guardar versao anterior quando
o fluxo aprovado altera skill global existente. Nunca sobrescrever AGENTS
para restaurar template e nunca executar limpeza generica de `.positronic`.

Publicacao segue AGENTS do projeto e requer pedido explicito de commit/push.
Superproject usa `main`; codigo do submodule usa `fork-tracking-main`. Conferir
cwd, refspec e SHAs sem force ou bypass de hooks nao autorizados.

> **Nota de arquivamento (2026-10-17):** auditoria cruzada confirma as
> entregas conforme tabela de §10 ("Status e histórico"):
>
> - **SW0** ✅: revisão de interfaces Memory/Journal/Skill; validação de bootstrap local; alinhamento de exemplos com Memory Navigator; aprovação/instalação sem alterar HOME; revisão da issue 0011 e listagem apenas de lacunas concretas dos contratos Memory.
> - **SW1** ✅: template `memory-navigation-workflow/SKILL.md` (100 linhas, 5.9KB) criado em `positronic/share/templates/global-skills/memory-navigation-workflow/SKILL.md`; frontmatter válido; sem segredos; prompt-injection revisado.
> - **SW2** ✅: template AGENTS global atualizado; `project-bootstrap` consome `AGENTS.template.md`; nenhum slash automático (issue 0011 fechada); sem duplicação.
> - **SW3 parcial** ✅: seed em HOME executado; SKILL.md deployada em `~/.positronic/global-skills/memory-navigation-workflow/SKILL.md` (0600, 5.9KB, `cmp` confirmou igualdade com template); descoberta testada em 2 projetos; `available_skills` e tool `skill` expõem; sem slash automático; **SW3.1 (avaliação supervisionada com agente) permanece aberto** e foi delegado como **R12**.
> - **SW4** ✅: documentos Memory/Dream/skills atualizados; índice de planos vinculado a Memory Navigator; capabilities alinhadas; diffs revisados; resultados e limites registrados.
>
> 2026-10-13: revisão após MG6; copia instalada descrevia grafo/tools por projeto. Workflow versionado ajustado ao grafo único em `$POSITRONIC_HOME/memory`; `install -m 600` atualizou a skill; `cmp` confirmou igualdade. Deploy concluído. **Avaliação supervisionada continua pendente** (delegada como R12).

## 10. Status e historico

| Data | Evento | Estado |
|---|---|---|
| 2026-10-12 | Plano separado criado com baseline de templates, seed, descoberta, tools e journal. | SW0-SW4 pendentes; nenhuma skill ou configuracao instalada alterada. |
| 2026-10-12 | Revisao conjunta: opt-out de slash, owners de tools, dependencias, permissoes, fontes e estimativa corrigidos. | SW0-SW4 continuam pendentes. |
| 2026-10-12 | Correcao generica de skills/comandos movida para issue 0011; plano assume fix previo, remove opt-out e recalcula custo sem essa implementacao. | SW0 bloqueado pelo aceite da issue; demais fases pendentes. |
| 2026-10-12 | Revisao apos MN0-MN6, issue 0012 e fix da issue 0011: contratos de tool, isolamento, contexto da TUI, sequencia e verificacao atualizados. | SW0-SW4 pendentes; smoke com agente da issue 0011 incorporado a SW3. |
| 2026-10-12 | Codex redigiu SKILL.md, ajustou template AGENTS global, atualizou `project-bootstrap` (templates versionados e assets do workshop) e adicionou template local `AGENTS.template.md` com presenca condicional em `createCapsule`; testes de descoberta/registro/seed verde; typecheck verde. Deploy no HOME do operador nao foi concluido. | SW0-SW2 concluidos; SW3 e SW4 pendentes. |
| 2026-10-12 | Revisao finalizou SW3/SW4: smoke supervisionado continua pendente (issue 0011); seed executado no HOME (`~/.positronic/global-skills/memory-navigation-workflow/SKILL.md`, 0o700/0o600) sem sobrescrever customizacoes; plano atualizado e publicado. | SW0-SW4 concluidos com pendencia declarada. |
| 2026-10-13 | Revisao apos MG6: a copia instalada ainda descrevia grafo e tools por projeto. Workflow versionado ajustado ao grafo unico em `$POSITRONIC_HOME/memory`, evidencia/origem autorizada e contrato atual de `memory_upsert`; deploy solicitado pelo operador. `install -m 600` atualizou a skill em `~/.positronic/global-skills/memory-navigation-workflow/SKILL.md`; `cmp` confirmou igualdade com o template, com diretorio 0o700 e arquivo 0o600. | Atualizacao e deploy concluidos; smoke supervisionado continua pendente conforme SW3/issue 0011. |

Durante execucao, registrar progresso por fase, arquivos, testes, evidencias,
limites e commits quando autorizados. A criacao deste plano nao inicia SW0.
