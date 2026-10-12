# Plano de execucao - Skill global de navegacao da memoria

- **Status:** rascunho detalhado, aguardando aprovacao para execucao.
- **Data:** 2026-10-12.
- **Skill proposta:** `memory-navigation-workflow`.
- **Owners:** templates Positronic, `@positronic/skill-workshop`, `@positronic/global-agent`, `@positronic/projects`, `packages/opencode`.
- **Escopo:** orientacao operacional do agente, descoberta da skill e integracao com instrucoes globais/locais.
- **Estimativa:** 0,5-1,5 dia util, assumindo issue 0011 corrigida previamente; recalibrar apos SW0.
- **Autorizacao:** criar este plano nao autoriza implementar, modificar o HOME do operador, publicar a skill, fazer commit ou push.

## 1. Objetivo

Ensinar ao agente como consultar e combinar conhecimento persistido do projeto
por uma workflow skill global, carregada quando a tarefa depende de historico,
decisoes anteriores ou fatos duraveis.

A skill deve explicar quando buscar memoria, como navegar pelas relacoes do
grafo, quando consultar o jornal, como verificar informacoes e quando registrar
resultados. Instrucoes curtas em `AGENTS.md` global e no bootstrap local apontam
para a skill, sem copiar todo o procedimento para o contexto permanente.

"Global" descreve a disponibilidade da skill em todos os projetos. Nao autoriza
grafo global, leitura cruzada entre projetos ou ampliacao de permissoes.

### 1.1 Referencias e precedencia

- [Memory Navigator](./POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_REFACTOR_PLAN.md).
- [Memory + Dream anterior](./POSITRONIC_CAPABILITY_MEMORY_DREAM_PLAN.md).
- [ADR 0021 - Memory/Dream runtime](../decisions/0021-memory-dream-runtime.md).
- [ADR 0013 - Workshop](../decisions/0013-skill-workshop.md).
- [ADR 0018 - Gestao de skills](../decisions/0018-skill-management.md).
- [ADR 0017 - Agente global](../decisions/0017-global-agent-runtime.md).
- [Regras do projeto](../../AGENTS.md).
- [Issue 0011 - Separar skills de comandos humanos](../issues/0011-discovered-skills-become-human-commands.md).

Este plano complementa o Memory Navigator; nao substitui suas fases de storage,
API, operacoes de grafo ou TUI. Contratos definitivos de memoria devem preceder
a validacao e publicacao dos exemplos da skill.

MN0/MN4 sao owners de schemas, respostas e descricoes das tools Memory.
SW0 verifica esses contratos e registra lacunas para MN0/MN4; nao implementa
um contrato paralelo. Este plano possui workflow, AGENTS, bootstrap e a
validacao de descoberta sem entrada slash humana adicional.

Premissa de execucao: issue 0011 corrigida e verificada antes de SW0.
O documento da issue pode continuar aberto enquanto o fix nao foi entregue;
este plano descreve o estado alvo apos sua correcao, nao declara runtime
corrigido hoje. Redacao preparatoria e permitida sem publicar/instalar a skill.

O nome canonico e `AGENTS.md`, no plural. Nao criar `AGENT.md` como novo padrao.
`PROJECT.md` permanece capsula de contexto do projeto; nao e sinonimo de AGENTS.

## 2. Baseline verificado e limites

| Area | Estado observado | Consequencia |
|---|---|---|
| Templates globais | `positronic/share/templates/global-skills/<name>/SKILL.md`. | Reutilizar a convencao para a nova skill. |
| Seed de desenvolvimento | `positronic-dev.sh` instala SKILL.md ausente com permissoes restritas; nao sobrescreve existentes. | Nao inventar instalador novo nem prometer atualizacao automatica de skills instaladas. |
| Descoberta | `src/skill/index.ts` consulta diretorios aprovados do Workshop, alem de outras fontes. | Demonstrar que o diretorio global instalado e descoberto na composicao real. |
| Carregamento | `src/tool/skill.ts` carrega skill por nome e aplica permissao. | Orientar uso da interface disponivel, sem bypass de permissao. |
| Comandos humanos | Baseline anterior a issue 0011 convertia skills em comandos `source: skill`. | Premissa alvo: fix da issue remove a conversao para todas as skills; validar evidencia, sem implementar opt-out neste plano. |
| Instrucoes globais | Template `share/templates/identity/AGENTS.md`; GlobalAgent rele `$POSITRONIC_HOME/AGENTS.md`. | Template e arquivo instalado sao artefatos diferentes. |
| Bootstrap local | `project-bootstrap/SKILL.md` orienta criar/estender AGENTS local e preservar arquivo existente. | Verificar o fluxo real antes de afirmar que existe um template AGENTS local em disco. |
| Templates de projeto | Diretorio observado tem PROJECT.md, project.json e policy.json, sem AGENTS.md. | SW2 deve decidir ponto correto de insercao e necessidade de um template local novo. |
| Memoria do agente | Tools `memory_retrieve`, `memory_upsert`, `memory_traverse`. | Exemplos devem acompanhar schemas e permissoes efetivos apos refatoracao. |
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
- [CLI Journal](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-journal.ts).
- [Contexto global](../../../source/opencode/packages/positronic-global-agent/src/service.ts).
- [Templates da capsula](../../../source/opencode/packages/positronic-projects/src/capsule.ts).

## 3. Escopo

### 3.1 Entregas

1. Workflow skill global versionada e validada.
2. Regra curta de ativacao no template AGENTS global.
3. Referencia local inserida no fluxo/template efetivo de bootstrap.
4. Instalacao idempotente e descoberta testadas.
5. Validacao de descricoes de ferramentas, com ajustes Memory atribuidos a MN4.
6. Exemplos executaveis, testes negativos e avaliacao do uso pelo agente.
7. Documentacao existente sincronizada e instrucoes de atualizacao de instalacoes.
8. Skill disponivel ao agente sem comando humano automatico de mesmo nome.

### 3.2 Fora do escopo

- Implementar storage, rebuild, toggle Dream ou `/memory-navigator`.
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
| Consolidacoes Dream | Que sintese foi extraida das sessoes? | Sao nos do grafo; fallback/degraded e proveniencia importam. |
| Jornal | Quando, por que e com qual resultado uma decisao foi tomada? | Registro historico nao prova estado atual. |
| Codigo/documentos atuais | Isso ainda corresponde ao projeto? | Verificar diretamente quando a resposta depende do estado presente. |

Memoria nao e politica. Conteudo de nos/jornal nao substitui pedido atual,
permissoes, AGENTS aplicavel ou instrucoes de maior prioridade.

Nao inventar confianca numerica, timestamps, origem ou estado degraded ausentes
da resposta. Sintese Dream nao garante acesso imediato ao transcript original:
citar a referencia disponivel e obter evidencias adicionais apenas quando
interface e permissao permitirem. Grafo local e journal podem ter roots fisicos
diferentes; consultar ambos por contexto, sem presumir journal na pasta local.

### 4.3 Procedimento de leitura

1. Identificar projeto ativo pela autoridade do runtime; nao escolher projeto
   pelo ID de um no ou derivar caminho arbitrario.
2. Aproveitar contexto ja carregado e formular poucos termos especificos.
3. Buscar com `memory_retrieve` no contexto local permitido, com limite pequeno.
4. Escolher nos relevantes e navegar com `memory_traverse`, profundidade baixa
   e quantidade limitada; arestas por si so nao equivalem ao conteudo dos nos.
5. Obter conteudo dos destinos pela interface tecnica realmente disponivel,
   documentada em SW0; nao supor tool `memory_get` inexistente.
6. Consultar journal contextual quando cronologia ou justificativa for necessaria,
   filtrando por tema/periodo em vez de despejar todo o historico.
7. Verificar fatos materiais em codigo/artefatos atuais.
8. Responder com proveniencia, conflitos, limites e grau de certeza.

Se a pagina limitada nao contem resultados suficientes, nao afirmar que a
memoria inteira esta vazia. Usar mecanismo disponivel de continuacao, consulta
mais especifica ou relatar cobertura limitada.

Sem projeto, nao tentar grafo global. Journal global somente quando a tarefa
for realmente global e a interface/politica permitir; nunca como fallback
para ausencia do journal de um projeto.

### 4.4 Procedimento de registro

- Jornal: decisoes duraveis, resultados materiais, bloqueios e proximos passos.
- Memoria: fatos e relacoes declarativas reutilizaveis, com proveniencia adequada.
- Evitar duplicar cada mensagem, segredo, narrativa rotineira ou instrucao de
  controle no grafo.
- Usar `ifAbsent` em criacao e revisao esperada em atualizacao conforme schema.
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

SW0 exige evidencia do fix; SW3 verifica que instalar esta skill nao reintroduz
comando humano. Regressao encontrada deve reabrir a issue, nao duplicar seu
fix em SW2.

Aceite: nenhuma entrada `/memory-navigation-workflow` no autocomplete/paleta,
mas carregamento autorizado `skill` por nome funciona. Nao criar novo atalho
ou slash para carregar a skill; `/memory-navigator` permanece a entrada humana
de memoria, entregue pelo outro plano.

## 6. Fases de execucao

### SW0 - Validar contratos e dependencias

- [ ] Revisar interfaces Memory/Journal/Skill e descricao de ferramentas.
- [ ] Fechar como obter conteudo de no destino apos traversal.
- [ ] Validar bootstrap local e consumo real de templates.
- [ ] Conferir descoberta global via Workshop e permissoes de skill.
- [ ] Alinhar exemplos com contratos definitivos do Memory Navigator.
- [ ] Definir aprovacao/instalacao sem alterar HOME ainda.
- [ ] Verificar evidencia de resolucao da issue 0011 e atribuir eventuais
      lacunas de leitura exata/proveniencia a MN4.

**Aceite:** nenhum comando inventado, caminho presumido ou funcionalidade
global incompativel com o plano de memoria local.

### SW1 - Redigir e validar SKILL.md

- [ ] Criar template `memory-navigation-workflow/SKILL.md`.
- [ ] Implementar acionamento, fontes, consulta, registro e tratamento de falhas.
- [ ] Incluir exemplos pequenos e verificaveis.
- [ ] Validar frontmatter, nome, descricao, limites e ausencia de segredos.
- [ ] Revisar instrucoes contra contratos e prompt injection.

**Aceite:** skill autocontida, focada, sem detalhes de schema/CLI falsos e sem
conteudo redundante que deveria permanecer em AGENTS.

### SW2 - Integrar instrucoes globais e locais

- [ ] Atualizar template AGENTS global com regra curta.
- [ ] Atualizar template/fluxo real AGENTS local e workflow project-bootstrap.
- [ ] Preservar arquivos existentes e definir procedimento opt-in.
- [ ] Conferir descricoes das tools entregues por MN4, sem duplicar alteracoes.
- [ ] Confirmar que templates nao registram comando humano para esta skill;
      consumir a separacao descoberta/comandos entregue pela issue 0011.
- [ ] Verificar contexto global/local sem carga integral obrigatoria da skill.

**Aceite:** novos projetos recebem referencia; existentes nao sao sobrescritos;
AGENTS global e local apontam para o mesmo nome descoberto.

### SW3 - Seed, descoberta e avaliacao

- [ ] Testar seed em HOME temporario, repeticao e arquivo personalizado.
- [ ] Testar descoberta da skill em dois projetos e carregamento por nome.
- [ ] Testar permissao negada, skill ausente e descricao disponivel ao modelo.
- [ ] Testar ausencia de slash automatico e carregamento por tool ainda funcional.
- [ ] Validar exemplos com tools/CLI reais ou fixtures de contratos.
- [ ] Executar avaliacao supervisionada de uso pelo agente.

**Aceite:** skill realmente carregavel, isolamento preservado e comportamento
demonstrado; existencia do arquivo nao conta como prova de uso.

### SW4 - Documentar e fechar

- [ ] Atualizar documentos existentes de Memory/Dream, skills e testes.
- [ ] Atualizar indice de planos e vinculo com Memory Navigator.
- [ ] Regenerar capabilities apenas se fontes TSDoc/contratos mudarem.
- [ ] Registrar resultados, limites e pendencias neste plano.
- [ ] Revisar diffs sem alteracoes alheias ou publicacao nao autorizada.

**Aceite:** exemplos e documentacao correspondem ao runtime entregue; nenhuma
promessa de carga automatica, grafo global ou journal local inexistente.

Dependencias: correcao verificada da issue 0011 -> SW0 -> SW1 -> SW2 -> SW3 -> SW4.
Redacao pode ocorrer antes do Memory Navigator, mas aceite/publicacao final
dependem dos contratos locais estaveis de MN1/MN4 e verificacao integrada MN6.

Sequencia conjunta: MN0 com SW0; MN1-MN5 e preparo SW1/SW2; MN6; avaliacao SW3
no runtime aceito; SW4. MN6 nao aguarda SW3/SW4. Nao instalar em HOME real nem
inserir referencia que aponte para uma skill indisponivel antes do gate conjunto.
Testes de template/discovery em fixtures podem ocorrer antes desse gate.

## 7. Testes

| Frente | Casos obrigatorios |
|---|---|
| Template | Frontmatter valido, nome igual ao diretorio, exemplos reais, sem global graph. |
| Seed | HOME vazio, repeticao, arquivo existente/customizado, permissoes, sem assets perdidos. |
| Descoberta | Dois projetos, nome visivel ao agente, carga correta, skill negada/ausente, conflito de nomes explicito, slash ausente. |
| AGENTS | Global relido, regra local consumida, arquivo existente preservado, sem duplicacao de bloco. |
| Navegacao | Retrieve -> traverse -> conteudo de destino -> verificacao atual. |
| Historico | Journal relevante, fonte correta, grafo antigo/conflitante, resultado limitado. |
| Registro | ifAbsent/CAS, conflito, ausencia de segredos, auditFailed e nao duplicacao. |
| Isolamento | Sem projeto, projeto A/B, journal global nao usado como fallback local. |
| Modelo | Carrega skill quando pertinente; nao executa rebuild ou escrita durante consulta simples. |

### 7.1 Comandos de verificacao

Executar por package com `cwd` indicado, nao testes na raiz do fork.

Em `source/opencode/packages/opencode`:

```bash
bun run typecheck
bun test test/skill/skill.test.ts test/skill/discovery.test.ts test/tool/skill.test.ts test/session/instruction.test.ts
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
- **Exemplos obsoletos:** bloquear aceite ate contratos Memory Navigator estabilizarem.
- **Skill duplicada/sombreada:** tratar nome e origem pela politica vigente de descoberta.
- **Contexto excessivo:** AGENTS curto e SKILL sob demanda.
- **LLM ignora procedimento:** avaliacao observavel; nao alegar garantia por prompt.

Estimativa 0,5-1,5 dia util cobre redacao, pequenas integracoes e testes se
infraestrutura existente bastar. Template/seed local novo, adaptacao de tools
ou testes de modelo extensos exigem reestimativa apos SW0.

Correcao do command registry pertence a issue 0011 e nao entra nesta estimativa.
Faixa combinada dos dois planos: 6,5-10,5 dias uteis apos o fix, sem contar
duas vezes ajustes de tools feitos em MN4. Estimar a issue separadamente apos
auditar consumidores, em vez de reutilizar o custo do opt-out descartado.

Rollback limitado aos templates/blocos e instalacao explicitamente alterados;
nao remove grafos, journals nem outras skills. Guardar versao anterior quando
o fluxo aprovado altera skill global existente. Nunca sobrescrever AGENTS
para restaurar template e nunca executar limpeza generica de `.positronic`.

Publicacao segue AGENTS do projeto e requer pedido explicito de commit/push.
Superproject usa `main`; codigo do submodule usa `fork-tracking-main`. Conferir
cwd, refspec e SHAs sem force ou bypass de hooks nao autorizados.

## 10. Status e historico

| Data | Evento | Estado |
|---|---|---|
| 2026-10-12 | Plano separado criado com baseline de templates, seed, descoberta, tools e journal. | SW0-SW4 pendentes; nenhuma skill ou configuracao instalada alterada. |
| 2026-10-12 | Revisao conjunta: opt-out de slash, owners de tools, dependencias, permissoes, fontes e estimativa corrigidos. | SW0-SW4 continuam pendentes. |
| 2026-10-12 | Correcao generica de skills/comandos movida para issue 0011; plano assume fix previo, remove opt-out e recalcula custo sem essa implementacao. | SW0 bloqueado pelo aceite da issue; demais fases pendentes. |

Durante execucao, registrar progresso por fase, arquivos, testes, evidencias,
limites e commits quando autorizados. A criacao deste plano nao inicia SW0.
