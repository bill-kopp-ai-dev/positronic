# Plano de execucao - Memory Navigator e Dream por projeto

- **Status:** MN0–MN6 implementados e verificados em 2026-10-12; evidências e limites na [execução MN6](../reports/POSITRONIC_MEMORY_NAVIGATOR_EXECUTION_2026-10-12.md).
- **Data:** 2026-10-12.
- **Fase:** refatoracao das capabilities F2.3/F2.4/F2.5.
- **Owners:** `@positronic/memory-graphify`, `@positronic/memory-explorer`, `packages/opencode`, `@opencode-ai/tui`.
- **Namespaces:** `experimental.positronic.memory.*`, `experimental.positronic.dream.*`.
- **Entrada humana unica:** `/memory-navigator`.
- **Estimativa:** 6-9 dias uteis, preliminar, incluindo testes e documentacao.
- **Autorizacao:** operador autorizou MN0–MN5 e esta execução MN6; não autoriza descartar dados existentes. Publicação de MN6 não foi solicitada.

> Este plano registra o Navigator contextual por projeto implementado em MN0–MN6.
> A autoridade, storage, proveniência e filtro atuais são globais e seguem a
> [ADR 0022](../decisions/0022-global-memory-evidence.md) e o [plano de
> refatoração global](./POSITRONIC_CAPABILITY_MEMORY_GLOBAL_REFACTOR_PLAN.md).
> Requisitos deste documento que dizem que não há grafo global são históricos.

## 1. Objetivo

Substituir a TUI Memory + Dream por um navegador de conhecimento simples,
contextual ao projeto. Preservar a capacidade tecnica do agente, mas limitar
a interface humana a construir, atualizar, excluir, reconstruir e navegar
no grafo, alem de ligar ou desligar o Dream.

"Manual" significa iniciar o processamento das sessoes do projeto por uma
acao da TUI. Nao significa desenhar nos, editar metadados ou cadastrar
relacoes individualmente.

O grafo e seu estado operacional ficam na pasta `.positronic` do projeto.
Nao teremos grafos globais nesta fase. Dream continua instance-scoped, com
intervalo relativo padrao de seis horas e habilitacao persistente por projeto.

### 1.1 Referencias

- [Plano anterior Memory + Dream](./POSITRONIC_CAPABILITY_MEMORY_DREAM_PLAN.md).
- [Skill de navegacao da memoria](./POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md).
- [Issue 0011 - Separar skills de comandos humanos](../issues/0011-discovered-skills-become-human-commands.md).
- [Capability Memory](../../../../docs/reference/capabilities/memory.md).
- [Capability Dream](../../../../docs/reference/capabilities/dream.md).
- [ADR 0014 - Memory Graphify](../decisions/0014-memory-graphify.md).
- [ADR 0015 - Dream System](../decisions/0015-dream-system.md).
- [ADR 0016 - Memory Explorer](../decisions/0016-memory-explorer.md).
- [ADR 0021 - Runtime Memory + Dream](../decisions/0021-memory-dream-runtime.md).
- [Regras do projeto](../../AGENTS.md).

Este plano substitui os requisitos de superficie humana, armazenamento e
habilitacao do plano anterior quando houver conflito. Nao reabre os demais
contratos sem uma decisao explicita: CAS, autorizacao, memoria nao confiavel,
locks, limites de processamento e recuperacao continuam obrigatorios.

Este plano possui a autoridade sobre contratos Memory/Dream e descricao das
tools. O plano da skill possui o conteudo do workflow, AGENTS e bootstrap.
Mudancas compartilhadas sao atribuidas a um unico owner/fase, sem implementar
duas vezes nem criar dependencia circular de aceite.

Premissa conjunta: issue 0011 corrigida e verificada antes dos gates MN0/SW0.
Ela remove a conversao automatica de skills em comandos humanos, nao apenas
para a skill de memoria. Seu fix nao pertence a este plano nem ao da skill.
Enquanto nao houver evidencia, a premissa e condicional e a issue permanece
aberta; atualizar planos nao modifica runtime.

## 2. Requisitos consolidados

| ID | Requisito |
|---|---|
| MN-R01 | Uma unica entrada humana `/memory-navigator`, sem `/memory` e `/dream` na TUI. |
| MN-R02 | Criar grafo manualmente usando sessoes elegiveis do projeto. |
| MN-R03 | Atualizar grafo manualmente incorporando novidades. |
| MN-R04 | Deletar grafo inteiro com confirmacao contextual. |
| MN-R05 | Deletar e recriar como reconstruir em staging e substituir apos sucesso. |
| MN-R06 | Visualizar e navegar em nos e conexoes, com detalhe somente leitura. |
| MN-R07 | Ligar e desligar Dream por projeto, com preferencia persistente. |
| MN-R08 | Persistir grafo e estado Memory/Dream em `<projectRoot>/.positronic/`. |
| MN-R09 | Dream ligado por padrao, intervalo relativo de seis horas, vinculado a instancias abertas. |
| MN-R10 | Sem novidades elegiveis, ciclo automatico nao chama LLM nem reconstrui o grafo. |
| MN-R11 | Ferramentas e CLI tecnicas continuam disponiveis ao agente, respeitando isolamento local. |
| MN-R12 | Sem migracao dos dados experimentais e sem infraestrutura externa de agendamento. |

### 2.1 Fora do escopo

- Horarios fixos 00:30/12:30, varredura global de todos os projetos e cron externo.
- Docker persistente, daemon proprio, `systemd`, operacao com processo encerrado.
- Migracao de grafos experimentais, import/export e portabilidade de backend.
- Grafo global, promocao cross-project e aceite de sugestoes na TUI.
- Editor de nos/arestas, filtros tecnicos, timeline e historico detalhado humano.
- Ingestao de arquivos, diffs Git, embeddings ou indice vetorial novo.
- Renderizar todos os nos de um grafo arbitrariamente grande simultaneamente.
- Impedir que um humano com shell execute comandos tecnicos: retirar da TUI
  nao constitui uma barreira de autorizacao por identidade.

## 3. Baseline verificado

| Area | Estado atual | Mudanca necessaria |
|---|---|---|
| Entrada TUI | `memory-explorer.tsx` registra `memory` e `dream`. | Uma rota e uma entrada de paleta `memory-navigator`. |
| Workspace | `workspace.tsx` tem Memories/Dream/Suggestions, CRUD individual, filtros e escopos. | Grafo, detalhe e pequeno painel de acoes, sem abas tecnicas. |
| Navegacao | `diagram.tsx` e `layout.ts` desenham subgrafos em celulas. | Reaproveitar com selecao, recentralizacao e limites visiveis. |
| Storage | `service.ts`/`config.ts` criam adapter usando HOME; DreamStore usa `<home>/dream`. | Resolver storage pela raiz registrada de cada projeto. |
| Configuracao | `runtime.ts` le configuracao global no startup; Dream default true. | Preferencia local persistente e recarregavel durante a vida da instancia. |
| Agendamento | `dream.ts` inicia apos um minuto e repete `Schedule.spaced`, default seis horas. | Preservar cadencia, adicionar gate de habilitacao e novidades. |
| Candidatos | `candidates.ts` pagina metadados, protege sessoes ativas e compara checkpoints. | Reaproveitar e alinhar status de novidades com a mesma elegibilidade. |
| Pipeline | Ledger duravel, CAS, locks, analise limitada e replay. | Operacoes sobre grafo inteiro, geracoes e reconstrucao em lotes. |
| API | Memory CRUD/Explorer e Dream run/status/runs/suggestions. | Acrescentar operacoes de grafo e configuracao local; preservar APIs tecnicas aplicaveis. |

### 3.1 Fontes principais

- [Runtime](../../../source/opencode/packages/opencode/src/positronic/memory/runtime.ts).
- [Access](../../../source/opencode/packages/opencode/src/positronic/memory/access.ts).
- [Candidatos](../../../source/opencode/packages/opencode/src/positronic/memory/candidates.ts).
- [Pipeline](../../../source/opencode/packages/opencode/src/positronic/memory/dream-pipeline.ts).
- [Store](../../../source/opencode/packages/opencode/src/positronic/memory/dream-store.ts).
- [Dream](../../../source/opencode/packages/opencode/src/dream.ts).
- [Adapter/service](../../../source/opencode/packages/positronic-memory-graphify/src/service.ts).
- [Plugin](../../../source/opencode/packages/tui/src/feature-plugins/positronic/memory-explorer.tsx).
- [Workspace](../../../source/opencode/packages/tui/src/feature-plugins/positronic/memory/workspace.tsx).
- [Cliente HTTP TUI](../../../source/opencode/packages/tui/src/feature-plugins/positronic/memory/api.ts).
- [Grupos HTTP](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/memory.ts).
- [Handlers HTTP](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts).

O baseline nao e uma certificacao de ausencia de bugs. Antes de reutilizar
pipeline/locks/adapters, verificar os comportamentos que esta refatoracao
exercita, especialmente atualizacao de nos Dream entre revisoes diferentes.

## 4. Decisoes de arquitetura e comportamento

### 4.1 Contexto e armazenamento

O servidor resolve `projectKey` para a raiz canonica do projeto registrado,
usando Projects. Cliente TUI nao fornece um caminho arbitrario de storage.
Entrar por um subdiretorio nao pode criar outro grafo do mesmo projeto.

Layout alvo, a confirmar no gate MN0:

```text
<projectRoot>/.positronic/memory/
  settings.json
  manifest.json
  coordinator.json          # janela/reserva automatica por projeto
  operations/
  generations/
    <generationID>/
      graphify/             # graph.json contextual do adapter Graphify
      memory.sqlite         # somente se backend SQLite estiver configurado
      dream/                # checkpoints, ledgers e estado da geracao
```

- `settings.json`: preferencia do projeto; sobrevive a delete/rebuild.
- `manifest.json`: versao do schema, geracao publicada ou ausencia de grafo.
- `operations/`: registros duraveis das operacoes, fora da geracao substituida.
- `coordinator.json`: cadencia/reserva automatica; sobrevive a delete/rebuild,
  assim como settings. Nao confundir janela de execucao com checkpoints.
- Geracao: unidade de publicacao de grafo e checkpoints coerentes.
- Graphify permanece default; SQLite permanece opcao explicita, sem failover.
- Backend e budgets continuam configurados no servidor; nao ha seletor na TUI.
- Definir permissao restrita, escrita atomica e validacao de schema.
- Nao apagar `.positronic` inteira: outras capabilities compartilham a pasta.
- Nao ler dados antigos no HOME por fallback silencioso.
- Sem projeto valido: estado explicativo, todas as acoes indisponiveis; nunca
  substituir contexto ausente por `global`.

O isolamento e obrigatorio em HTTP, CLI, tools, recall e Dream. A sintaxe
tecnica existente pode ser preservada, mas requests de grafo global devem
falhar explicitamente como contexto indisponivel. Memoria de sessao pode
continuar como contexto tecnico local ao projeto, sem controle humano.
Excluir/reconstruir o grafo abrange os contextos Memory do projeto, incluindo
os de sessao; nao exclui as sessoes-fonte do runtime.

Geracao publicada vazia e diferente de ausencia de geracao: excluir o ultimo
no individualmente nao executa "Deletar grafo". Escrita tecnica `memory_upsert`
sem grafo pode inicializar uma geracao vazia e gravar o primeiro no sob o lock
comum, sem LLM e somente com permissao de escrita. Apenas consultar nunca cria
storage de grafo. Essa inicializacao nao consolida sessoes nem cria checkpoints.

O journal permanece sob o contrato atual de Journal, inclusive seu storage
no HOME quando aplicavel. A regra de storage local deste plano cobre somente
Memory/Dream; nao move journal, skills globais ou sessoes-fonte.

### 4.2 Habilitacao do Dream

Preferencia local alvo: `{ version: 1, dreamEnabled: boolean }`.
Na ausencia do arquivo/campo, o valor efetivo e `true`. Budget e intervalo
continuam globais. A antiga opcao global de habilitacao precisa ser
explicitamente substituida/depreciada, sem sobrepor silenciosamente o toggle.

- Persistir a preferencia antes de responder sucesso a TUI.
- Toggle desligado bloqueia novas submissoes automaticas imediatamente.
- Serializar leitura da preferencia e reserva automatica com a alteracao do
  toggle: apos a resposta de desligamento, nenhuma nova reserva automatica
  pode ser criada com um valor antigo. Job ja reservado conta como iniciado.
- Execucao ja iniciada pode concluir; mostrar "Desligado; operacao em andamento".
- Operacoes manuais sao permitidas com Dream desligado.
- Ler preferencia no gate de cada ciclo, incluindo mudancas por outra instancia.
- Configuracao local corrompida nao equivale a arquivo ausente: impedir nova
  execucao automatica e expor diagnostico; nao reativar por default.
- Varios subdiretorios/instancias do projeto compartilham preferencia e locks.
- Nao alterar permissao/politica para tornar o toggle artificialmente efetivo.

### 4.3 Agendamento preservado

Manter o coordenador scoped e o intervalo relativo configuravel, default seis
horas. Preservar tambem o atraso inicial atual de um minuto, submetido ao gate.
Nao executar uma reconstrucao imediatamente ao ligar o toggle: a proxima
verificacao segue a cadencia da instancia, sem criar fibras duplicadas.

Sem instancia/processo ativo, nao prometer horario de execucao. Ao encerrar
a instancia, cancelar o coordenador e aplicar a recuperacao duravel existente.
Fechar apenas o Navigator nao cancela uma operacao do servidor.

Um lock apenas durante a run nao impede duas instancias de executar ciclos
seguidos na mesma janela. Persistir por projeto a reserva da verificacao
automatica e `nextAutomaticCheckAt`, com revalidacao atomica de preferencia e
prazo antes de iniciar. Instancias compartilham a janela relativa; reiniciar
ou abrir outra instancia nao antecipa um ciclo ja reservado/concluido.
Sem estado anterior, primeira verificacao apos o atraso de um minuto.
Checks no-op tambem avancam a janela; operacoes manuais nao alteram a cadencia.
Falha/cancelamento preserva pendencias para a proxima janela, sem retry
automatico em loop. Nao persistir promessa de execucao sem instancia ativa:
o status distingue prazo previsto de coordenador ativo e gate bloqueado.

### 4.4 Novidades e checkpoints

Fonte do grafo nesta fase: sessoes elegiveis do projeto. "Alteracao" significa
nova sessao ou nova revisao de sessao nao consolidada, nao modificacao de Git.
Nao ha ingestao de codigo nesta entrega.

1. Examinar metadados paginados sem chamar LLM.
2. Aplicar a mesma politica de projeto, idade e atividade usada pelo pipeline.
3. Comparar sessao/revisao com checkpoint da geracao ativa.
4. Somente candidatos pendentes seguem para transcript/analise.
5. Revalidar sessao antes de escrita e antes de checkpoint.
6. Avancar checkpoint por evidencia concluida, nunca por mera verificacao.

O marcador nao e um corte temporal "agora menos seis horas". Informacoes
pendentes sobrevivem a falhas, desligamento e limites de lote.
`lastCheckedAt` e diferente de `lastSuccessfulUpdateAt`.

O status deve distinguir:

- Sem alteracoes elegiveis.
- Alteracoes pendentes.
- Sessoes recentes/ativas aguardando elegibilidade.
- Verificacao em andamento ou indisponivel.

Contagem parcial precisa ser marcada como limitada; nao declarar zero apos
examinar apenas a primeira pagina. Metadata timestamp e um pre-filtro:
preservar fingerprint de transcript e protecoes de revisao do pipeline.

Auditar a associacao de sessoes ao projeto: hoje ha comparacao por
`session.directory === input.directory`. A raiz e subdiretorios devem
convergir para a propriedade do projeto, sem incluir um projeto registrado
aninhado ou vizinho por um simples teste de prefixo.

### 4.5 Contrato das quatro operacoes

| Operacao | Pre-condicao | Resultado |
|---|---|---|
| Criar | Nao ha geracao publicada. | Processar fontes elegiveis e publicar primeiro grafo. |
| Atualizar | Existe geracao publicada. | Aplicar novidades por checkpoint; sem novidades retorna no-op. |
| Deletar | Existe geracao publicada, confirmacao e revisao atual. | Remover publicacao, descartar checkpoints/ledgers/supressoes da geracao; manter settings e fontes. |
| Recriar | Existe geracao publicada, confirmacao e revisao atual. | Reconstruir em nova geracao e substituir apos sucesso. |

Desde a [correcao da issue 0010](./POSITRONIC_MEMORY_EMPTY_CREATE_FIX_PLAN.md),
"Criar" sem sessoes elegiveis publica uma geracao vazia, sem chamadas LLM.
Em recriacao, se nao houver fontes elegiveis, manter o grafo
anterior e explicar o motivo. Nunca reutilizar checkpoints da geracao antiga
para pular fontes durante reconstruir.

Atualizacao manual usa a mesma elegibilidade da automatica. Reconstruir
reprocessa fontes ja consolidadas, mas nao inclui sessoes ativas; nao usar
`force` existente sem revisar sua politica de idade e seus efeitos.

Delete com Dream ligado informa que o grafo pode ser criado no proximo ciclo.
Nao desligar Dream implicitamente. Recriar nao altera a preferencia.

O ciclo automatico escolhe Criar quando nao ha geracao e Atualizar quando
existe, somente se houver novidades elegiveis. Nunca escolhe Recriar.
Excluir uma sessao-fonte nao e uma novidade de consolidacao nesta fase:
nao remover automaticamente conhecimento historico. Recriar usa apenas fontes
ainda disponiveis e descarta tambem nos inseridos manualmente pelo agente;
a confirmacao deve explicar essa perda, nao prometer preservacao desses nos.

### 4.6 Lotes, limites e concorrencia

- Reconstrucao completa nao e uma unica run limitada a `maxSessions`.
- Persistir progresso e percorrer lotes ate esgotar o conjunto elegivel
  definido no inicio da operacao; novas revisoes ficam para atualizacao futura.
- Fixar IDs e revisoes/fontes da operacao; se uma fonte mudar, ficar ativa ou
  desaparecer antes de ser processada, nao misturar revisoes silenciosamente.
  Marcar cobertura parcial e exigir reinicio a partir das fontes atuais para
  publicar uma reconstrucao completa. Nao prometer snapshot de transcripts
  antigos que o runtime nao armazena.
- Reaproveitar limites de input, output, sessoes e duracao; nao remove-los para
  anunciar conclusao. Definir tambem limite total de operacao/custo no MN0.
- Ao atingir budget, manter staging e estado parcial/retomavel; nao substituir
  o grafo antigo por uma reconstruicao incompleta apresentada como completa.
- Explicitar no status quando fallback local produziu resultado degradado.
- Confirmacao manual mostra projeto, acao e limites/custo potencial de LLM.
- Chave idempotente distingue criar/atualizar/deletar/recriar e geracao alvo.
- Uma operacao exclusiva por projeto, entre processos e instancias.
- Mutacoes individuais do agente usam a mesma disciplina de lock/geracao.
- Durante criar/recriar/atualizar/deletar, mutacoes tecnicas concorrentes
  retornam conflito/ocupado em vez de escrever no grafo antigo. Leituras
  continuam disponiveis na geracao publicada. A exclusividade logica persiste
  entre lotes; operacao parcial libera a reserva de execucao, mas staging
  retomado revalida revisao base, fontes e checkpoints antes de continuar.
- Publicacao valida a revisao capturada: se o grafo mudou durante staging,
  retornar conflito e manter o antigo, sem perder escritas concorrentes.
- Leitores resolvem uma geracao consistente por request; cursores ficam
  vinculados a ela e falham claramente apos substituicao.
- Nao trocar arquivos SQLite abertos: fechar/dispor handles corretamente.
- Usar manifest atomico e protocolo de recuperacao, pois gravar varios arquivos
  separadamente nao torna grafo e checkpoints uma transacao.
- Limpeza de geracoes antigas so ocorre apos publicacao confirmada e quando
  nao houver leitores/operacoes que dependam delas.
- Limites por run sao budgets por lote; toda operacao manual mostra tambem
  seu teto agregado, sem custo LLM ilimitado oculto. Um novo pedido explicito
  de retomada autoriza somente o novo budget exibido.

### 4.7 Funcionalidades tecnicas preservadas

CLI/tools de query/get/upsert/traverse e as operacoes tecnicas aplicaveis
continuam fora do Navigator. CRUD individual nao aparece como slash humano
novo, atalho oculto ou item de paleta desta TUI.

Query/get/upsert/traverse nao sao todos nomes de tools: tools atualmente
registradas sao `memory_retrieve`, `memory_upsert`, `memory_traverse`.
`get`/paginacao existem nas interfaces tecnicas CLI/HTTP. MN4 deve garantir
leitura exata por referencia e revisao acessivel ao agente, incluindo conteudo
dos destinos de traversal; a skill nao deve inferir uma tool `memory_get`.
Preservar proveniencia minima na resposta limitada e deixar ausencia de
metadata por truncamento explicita, sem tratar `degraded` como campo de no
quando estiver disponivel apenas no detalhe da run.

Nao promover memoria global nem gerar sugestoes cross-project nesta fase.
Preservar o Workshop independente; nao apagar propostas ja existentes ao
excluir o grafo. Eventuais propostas locais ja suportadas pelo Dream continuam
fora da superficie humana deste Navigator e seguem suas proprias permissoes.
Nao introduzir aprovacao automatica de skills.

Recall opcional continua dado nao confiavel, local ao projeto, sem tentativa
de busca global como fallback. Sessoes globais sem projeto ficam sem recall
desta capability e recebem diagnostico explicito nos comandos tecnicos.

## 5. Superficie HTTP proposta

Reutilizar query/get/explorer para leitura. Acrescentar contratos de dominio
em vez de implementar delete/rebuild como loops de CRUD no cliente.
Nomes abaixo sao propostas a fechar em MN0, nao APIs ja existentes.

| Endpoint relativo a `/experimental/positronic` | Contrato proposto |
|---|---|
| `GET /memory/navigator/status` | Projeto resolvido, grafo, preferencia, novidades, ultima atualizacao, proxima verificacao e operacao atual. |
| `POST /memory/graph/operate` | Acao, projectKey, idempotencyKey, revisao/confirmacao quando destrutiva; retorna operationID. |
| `GET /memory/graph/operations/:id` | Progresso duravel, fase, lotes, resultado, degraded, erro e possibilidade de retomar. |
| `POST /dream/project/settings` | Alterar dreamEnabled com revisao esperada; retorna preferencia persistida e revisao. |

Status inclui `settingsRevision` mesmo antes do primeiro arquivo de settings,
com token deterministico de estado ausente, alem de `graphRevision` distinta
da revisao individual de um no. Identidade do projeto vem do contexto
autorizado; projectKey explicito deve ser validado, nao considerado permissao.

`operate` recebe tambem `resumeOperationID` quando a mesma acao retoma staging
parcial. Replay da mesma idempotencyKey apenas devolve a operacao original;
retomada usa chave nova, referencia original, revisao base e novo budget
confirmado. Nao adicionar botao humano "Retomar": Criar/Recriar detecta sua
operacao parcial e oferece continuar ou reiniciar no dialogo da propria acao.
Atualizar parcial retoma planos pendentes na proxima chamada, preservando CAS.
Delete descarta staging pendente explicitamente e o torna irretomavel.

Prever estados de operacao `queued/running/success/partial/failed/cancelled`
ou equivalente explicito, mais resultado no-op sem consumo de LLM.
Resultado de delete distingue publicacao removida de limpeza fisica pendente.

Servidor valida autorizacao de leitura/escrita/destruicao, projeto e revisoes.
ID de operacao de outro projeto nao concede acesso. Falhas: 400 entrada
invalida, 403 negado, 404 ausente, 409 conflito/ocupado, 503 indisponivel.
Audit registra metadados e resultado, nunca transcripts completos.
Se gravou e audit falhou, comunicar "gravado; auditoria indisponivel"; nao
orientar retry destrutivo sem verificar estado.

TUI usa `api.request`, nao abre storage local nem invoca uma CLI filha.

## 6. Especificacao da TUI

### 6.1 Composicao

```text
Memory Navigator | nome do projeto                  Ajuda | Fechar
Dream: Ligado | Proxima verificacao: ... | Alteracoes pendentes

Grafo navegavel                         Detalhe do no selecionado
(nos e conexoes, subgrafo limitado)      (conteudo somente leitura)

Criar | Atualizar | Deletar | Deletar e recriar | Dream: Ligado
Ultima atualizacao / progresso / mensagem de resultado
```

- Sem abas Memories/Dream/Suggestions e sem seletor de escopo/backend.
- Acao principal contextual: Criar se ausente; Atualizar se existente.
- Delete/rebuild visualmente secundarios e sempre confirmados.
- Toggle visivel com rotulo textual, nao apenas cor.
- Mostra ausencia de projeto, ausencia de grafo, vazio, carregamento e erro
  como estados distintos.
- Em terminal estreito, detalhe abaixo do grafo; preservar acoes acessiveis.
- Muitos nos: subgrafo bounded, "mostrando parte do grafo" e continuacao
  navegavel; componentes desconectados precisam ser alcancaveis.
- Quando nao houver centro, selecionar ponto inicial deterministico e
  desenhar o grafo; nao manter apenas uma lista por falta de `center`.
- Reaproveitar fallback ASCII automaticamente, sem mais um controle humano.
- Nos podem ter identificacao amigavel; revisoes/UUIDs tecnicos nao dominam
  o painel. Conteudo e controles de terminal permanecem sanitizados.

### 6.2 Interacao

- Tab/Shift+Tab: foco entre grafo, detalhe e acoes.
- Setas ou j/k: selecao no grafo, rolagem no detalhe e escolha nas acoes;
  Enter: recentralizar no grafo ou executar acao focada, sem dupla interpretacao.
- Backspace: voltar ao centro anterior.
- Esc: cancelar dialogo ou retornar a rota anterior.
- `?`: ajuda curta apenas com controles presentes nesta interface.
- Nao manter atalhos antigos de CRUD, filtros, scope, sugestoes ou force.
- Sem slash adicional para Dream; paleta "Open Memory Navigator" e eventual
  keybind existente apontam para a mesma rota.
- Unica entrada humana refere-se a esta capability, nao remove comandos de
  outras capabilities. Skills operacionais descobertas nao devem gerar slash
  automaticamente, conforme contrato corrigido da issue 0011; o plano separado
  valida `memory-navigation-workflow`, preservando carregamento para o agente.
- Polling limitado durante operacao; closing aborta requests do cliente,
  mas nao cancela jobs do servidor. Reabrir recupera operacao/progresso.
- Falhas de resources devem manter a rota aberta e permitir tentar novamente.

## 7. Plano de execucao por fases

Cada fase exige testes focados e atualizacao incremental deste checklist.
Nao marcar concluido apenas pela existencia de arquivos ou handlers.

### MN0 - Gate de arquitetura e contratos

- [x] Ler AGENTS aplicaveis e revisar baseline real, schemas e rotas.
- [x] Verificar evidencia de correcao da issue 0011, sem implementar esse fix
      dentro da refatoracao Memory/Dream.
- [x] Fechar layout de geracoes, ownership das sessoes e protocolo de publicacao.
- [x] Fechar budgets totais de rebuild, retomada e elegibilidade.
- [x] Atualizar ADR 0021 e referencias 0014/0015/0016 conforme necessario;
      nova ADR somente se justificada, verificando numero livre.
- [x] Formalizar retirada do escopo global e da habilitacao global antiga.
- [x] Registrar contratos HTTP/TSDoc e comportamento de ausencia de projeto.
- [x] Fechar contrato agente de leitura exata/proveniencia e reserva de janela
      automatica compartilhada, em alinhamento com SW0 do plano da skill.

**Aceite:** nenhuma ambiguidade sobre storage, toggle, delete, reconstruir ou
fonte de novidades; decisoes arquiteturais aprovadas antes de alterar runtime.

### MN1 - Storage e roteamento por projeto

- [x] Introduzir resolucao canonica de storage por projeto registrado.
- [x] Adaptar autoridade Memory, adapter lifecycle e DreamStore ao novo root.
- [x] Implementar manifest, settings, schemas e geracoes sem migracao do HOME.
- [x] Adaptar access, tools, CLI, recall e Explorer a mesma autoridade local.
- [x] Impedir acesso global/fallback e isolamento incorreto por subdiretorio.
- [x] Validar permissao, paths, symlinks e preservacao de outras capabilities.

**Aceite:** A e B podem usar mesmo ID sem vazamento; restart preserva dados;
entrar por subdiretorio de A usa o mesmo grafo; SQLite fecha seus handles.

### MN2 - Operacoes sobre grafo e pipeline

- [x] Implementar criar/atualizar/deletar/recriar no dominio.
- [x] Coordenar locks, revisoes, idempotencia e mutacoes do agente.
- [x] Implementar staging, publicacao atomica e recuperacao apos crash.
- [x] Fazer rebuild em multiplos lotes com progresso persistido.
- [x] Invalidar cursores/planos antigos apos troca de geracao.
- [x] Resetar checkpoints e supressoes apenas da geracao excluida.
- [x] Corrigir regressao se novas evidencias Dream forem puladas como
      "superseded" sem comprovar precedencia: uma nova revisao deve atualizar
      observacao existente quando CAS permite; edicao humana continua protegida.
- [x] Manter possivel partial/degraded sem declarar reconstruir completo.

**Aceite:** recriar processa mais que um lote, falha mantem grafo antigo,
delete nao apaga fontes/settings/Workshop e retries nao duplicam efeitos.

### MN3 - Dream local e gate de novidades

- [x] Persistir toggle com default true e revisao esperada.
- [x] Revalidar toggle antes de cada submissao automatica.
- [x] Reservar atomicamente a janela por projeto e impedir ciclos sequenciais
      duplicados entre instancias, inclusive quando nao ha novidades.
- [x] Manter atraso inicial, intervalo relativo e lifecycle scoped existentes.
- [x] Reutilizar metadados/checkpoints sem chamadas LLM quando nao ha novidades.
- [x] Expor estados de elegibilidade, lastCheckedAt e ultima atualizacao.
- [x] Preservar pendencias apos falhas, budgets e periodos desligados.
- [x] Garantir que reativar nao cria coordinator duplicado.

**Aceite:** desligado nao inicia novo job; manual continua disponivel; proximo
ciclo sem novidades faz zero chamadas LLM; varias instancias nao duplicam run.

### MN4 - HTTP e clientes tecnicos

- [x] Implementar schemas/grupos/handlers dos contratos aprovados.
- [x] Adicionar status/progresso, preferencia local e operacoes idempotentes.
- [x] Aplicar autorizacao, confirmacao contextual e mapeamento de erros.
- [x] Adaptar CLI tecnica sem expor controles extras na superficie humana.
- [x] Adaptar api.ts/types.ts e regenerar clientes quando necessario.
- [x] Entregar leitura exata dos destinos, revisoes e proveniencia pelas
      interfaces permitidas ao agente; atualizar descricoes tecnicas aqui,
      sem delegar mudanca de runtime ao plano de conteudo da skill.

**Aceite:** chamadas remotas usam o filesystem do servidor, conflito e erro
nao sao convertidos em sucesso/vazio e projeto B nao acessa operacoes de A.

### MN5 - Memory Navigator

- [x] Registrar somente `/memory-navigator`; remover entradas humanas antigas.
- [x] Simplificar workspace para grafo/detalhe/acoes/toggle/status.
- [x] Reutilizar layout visual com centro inicial e componentes desconectados.
- [x] Implementar confirmacoes claras, progresso e retomada contextual.
- [x] Eliminar handlers/requests invisiveis de filtros, CRUD e Suggestions.
- [x] Implementar responsive/foco/retorno de rota/cleanup.
- [x] Atualizar ajuda, paleta e referencias ao keybind antigo.

**Aceite:** operador realiza as seis possibilidades sem comandos tecnicos;
abrir a tela nao altera grafo nem chama LLM; nao ha abas ou atalhos residuais.

### MN6 - Verificacao integrada e documentacao

- [x] Executar matriz automatizada completa e typecheck focado.
- [x] Executar smoke TUI real com Graphify e SQLite.
- [x] Revisar concorrencia, falhas e lifecycle com segundo ciclo de auditoria.
- [x] Atualizar plano anterior como historico/supersedido nos pontos pertinentes.
- [x] Atualizar MEMORY_DREAM.md, TEST-GUIDE.md, indice de planos e ADRs existentes.
- [x] Atualizar fontes TSDoc e regenerar capabilities; nao editar gerados a mao.
- [x] Registrar evidencias e limites restantes sem promessa de "100% funcional".

**Aceite:** todos os requisitos MN-R01..MN-R12 tem evidencia; testes e smoke
demonstram comportamento, inclusive negativos, em ambos os backends.

Dependencias: correcao verificada da issue 0011 -> MN0 -> MN1 -> MN2/MN3 -> MN4 -> MN5 -> MN6.
MN2 e MN3 compartilham estado/locks; definir interfaces antes de trabalho paralelo.
SW0 pode colaborar com MN0; SW1/SW2 podem preparar templates sem instalar a
skill. MN6 nao depende de SW3/SW4. A avaliacao integrada da skill ocorre depois
do aceite MN6, e seu fechamento fica em SW4: nao ha ciclo de dependencias.

## 8. Matriz de testes obrigatoria

| Area | Cenarios minimos |
|---|---|
| Storage | Dois projetos, mesmo ID, subdiretorio, projeto aninhado, restart, config corrompida, acesso global rejeitado. |
| Seguranca | Path arbitrario, symlink inesperado, leitura/escrita negada, operationID de outro projeto, confirmacao divergente. |
| Criar | Sem grafo, nenhuma fonte, varias paginas de sessoes, mais que maxSessions, retry apos crash. |
| Atualizar | No-op sem LLM, sessao nova, revisao nova sobrescreve observacao Dream antiga via CAS, edicao humana preservada, upsert sem grafo. |
| Deletar | Confirmacao, CAS stale, run concorrente, checkpoints removidos, settings/fontes/outros arquivos intactos. |
| Recriar | Multiplos lotes, limite total, fonte alterada/ativa/removida, perda confirmada de nos manuais, retomada via acao original, publicacao atomica. |
| Geracoes | Mutacao concorrente, cursor antigo, falha entre escrita e rename, cleanup adiado, handles SQLite. |
| Novidades | Mais de 100 sessoes, ativa/recente, timestamp/checkpoint, falha sem avancar watermark, desligado por varias janelas. |
| Dream | Default true, toggle/restart, janela compartilhada entre instancias inclusive no-op, reserva simultanea com disable, enable sem fibras duplicadas. |
| API | Status/progresso, idempotencia repetida/divergente, erros 400/403/404/409/503, auditFailed. |
| Agente | CLI/tools/recall locais, sem fallback global, contexto remoto, mutacao individual com geracao correta. |
| TUI | Apenas slash novo, grafo inicial visivel, foco/teclado, componentes desconectados, terminal estreito, erro recuperavel. |
| Lifecycle | Fechar/reabrir Navigator, dispose de instancia, cancelamento recuperavel, locks abandonados com owner recovery. |

### 8.1 Comandos automatizados

Executar Shell com `cwd` indicado; nao rodar `bun test` na raiz do fork.
Ampliar arquivos existentes sempre que adequado e acrescentar suites novas
somente quando a separacao de responsabilidade justificar.

Em `source/opencode/packages/opencode`:

```bash
bun run typecheck
bun test test/memory-runtime.test.ts test/dream-runtime.test.ts test/dream-candidates.test.ts test/dream-pipeline.test.ts test/dream-analysis.test.ts test/memory-recall.test.ts test/memory-tools-v2.test.ts test/memory-graph-operations.test.ts test/server/httpapi-positronic-memory.test.ts test/cli/positronic-memory-cli.test.ts
```

Em cada package, separadamente:

```bash
# cwd: source/opencode/packages/positronic-memory-graphify
bun test
bun run typecheck

# cwd: source/opencode/packages/positronic-memory-explorer
bun test
bun run typecheck

# cwd: source/opencode/packages/positronic-skill-workshop
bun test
```

Em `source/opencode/packages/tui`:

```bash
bun run typecheck
bun test test/feature-plugins/positronic/memory-workspace.test.tsx test/feature-plugins/positronic/memory-flows.test.tsx
```

Em `source/opencode`:

```bash
bun run docs:capabilities
bun run docs:capabilities:check
```

Na raiz do superproject:

```bash
./positronic/scripts/positronic-typecheck.sh
git diff --check
```

Usar TestClock para intervalos, sinais/Deferred para sincronizacao e fixtures
temporarias para projetos/storage. Nao esperar seis horas reais nem usar
sleeps arbitrarios para "aguardar" jobs. Mock LLM com contador prova no-op.
Verificar exit code real; nao mascarar falhas com pipeline `| tail`.

### 8.2 Smoke humano

1. Registrar projetos temporarios A e B e abrir sessao em A. Controlar o clock
   ou desligar Dream durante testes de operacoes manuais, para o ciclo inicial
   nao criar o grafo antes da acao Criar; testar default ligado separadamente.
2. Abrir `/memory-navigator`; verificar projeto e estado sem grafo.
3. Criar fontes elegiveis e iniciar Criar; confirmar budget/projeto.
4. Ver grafo, selecionar nos, navegar por conexoes e componente desconectado.
5. Atualizar sem novidades; confirmar no-op e zero chamadas LLM.
6. Alterar sessao elegivel; confirmar pendencia e nova atualizacao visivel.
7. Desligar Dream, reabrir instancia e confirmar preferencia preservada.
8. Reativar; verificar cadencia de teste controlada, sem submissao duplicada.
9. Recriar com falha injetada; confirmar grafo antigo legivel.
10. Retomar/concluir; conferir nova geracao e invalidacao de cursor anterior.
11. Deletar; verificar settings/fontes intactos e aviso se Dream ligado.
12. Abrir B e confirmar isolamento; repetir fluxo com SQLite.
13. Abrir pela subpasta de A, usar terminal estreito e fechar durante job.
14. Confirmar que `/memory`, `/dream`, Suggestions e CRUD nao aparecem na TUI.

## 9. Definition of Done

- [ ] Unica entrada humana `/memory-navigator`, seis possibilidades previstas.
- [ ] Storage Memory/Dream exclusivamente local ao projeto, sem fallback global.
- [ ] Toggle persistente, default true, efeito imediato em novas runs automaticas.
- [ ] Cadencia atual preservada e dependencia de instancia documentada.
- [ ] Novidades baseadas em sessoes/checkpoints, sem LLM em no-op.
- [ ] Rebuild bounded, multilote, recuperavel e com publicacao consistente.
- [ ] Delete/rebuild nunca removem fontes ou dados de outras capabilities.
- [ ] Ferramentas tecnicas do agente continuam funcionais no contexto local.
- [ ] Testes de ambos os backends, API, tools/recall e TUI passam.
- [ ] Smoke real registrado e documentacao/capabilities sincronizadas.
- [ ] Nenhum requisito e declarado entregue sem evidencia correspondente.

## 10. Custo, riscos e plano B

### 10.1 Estimativa preliminar

| Frente | Dias uteis |
|---|---:|
| MN0 - Contratos e arquitetura | 0,5 |
| MN1 - Storage local | 1-1,5 |
| MN2 - Operacoes e geracoes | 1,5-2,5 |
| MN3/MN4 - Toggle, novidades e API | 1-1,5 |
| MN5 - TUI | 1 |
| MN6 - Integracao, auditoria e docs | 1-2 |
| Total aproximado | 6-9 |

Frente separada da skill: 0,5-1,5 dia util apos correcao da issue 0011,
conforme plano proprio. Faixa combinada: 6,5-10,5 dias uteis, sem dupla
contagem dos contratos/tools Memory de MN4. O custo da issue e separado
e nao faz parte do total 6-9 desta tabela nem da faixa combinada.

Estimativa para pessoa familiarizada com Bun/Effect/OpenTUI, nao compromisso
de prazo. MN0 deve recalibrar se geracoes, lifecycle SQLite ou propriedade
de sessoes exigirem mudancas maiores. Custos LLM dependem de modelo e fontes;
rebuild reanalisa historico, update/no-op devem minimizar chamadas.

### 10.2 Riscos prioritarios

1. Reutilizar pipeline que pula nova evidencia como se fosse mais antiga.
   Mitigacao: regressao de duas revisoes da mesma sessao com conteudo distinto.
2. Confundir isolamento por projectKey com storage realmente local.
   Mitigacao: inspecionar paths dos dois backends e testar ausencia de HOME.
3. Declarar reconstruir completo apos um lote.
   Mitigacao: fixture maior que maxSessions, progresso e budget total.
4. Publicar grafo e checkpoints de geracoes diferentes.
   Mitigacao: manifest atomico e testes de crash em fronteiras de publicacao.
5. Toggle visual diferente da preferencia efetiva.
   Mitigacao: status servidor, CAS e revalidacao a cada submissao.
6. Confundir mudanca de arquivo Git com evidencia de sessao.
   Mitigacao: rotulo humano preciso e documentacao de fontes.
7. Agente escrever no grafo antigo durante rebuild.
   Mitigacao: geracoes, revisao esperada e lock comum a todas as mutacoes.

### 10.3 Rollback e descarte

- Antes de publicacao, falha de rebuild mantem manifest/geracao antiga.
- Apos publicacao, recuperacao usa registro duravel; nao fazer fallback
  silencioso para HOME ou outro backend.
- Dados de teste sao descartaveis, mas limpeza exige escopo Memory/Dream
  explicitamente validado; nao excluir sessoes, projetos ou `.positronic` inteira.
- Rollback de codigo deve ser planejado por commits especificos e autorizado.
  Como nao ha migracao reversa, nao prometer compatibilidade automatica do
  storage novo com runtime antigo.
- Se a TUI visual ficar bloqueada, concluir backend e testes sem declarar
  entrega humana completa; nao restaurar controles tecnicos como substituto.

## 11. Publicacao quando solicitada

Somente apos autorizacao explicita para commit/push, aplicar as regras em
`positronic/AGENTS.md`: superproject publica em `main`; submodule publica
codigo em `fork-tracking-main`, embora ambos usem a mesma URL remota.
Nunca empurrar o `main` local do submodule para o `main` remoto do superproject.

Conferir `git rev-parse --show-toplevel`, historico remoto, SHA e `git ls-tree`
antes de publicar. Preferir fast-forward. Divergencia exige analise e
autorizacao antes de force; nao ignorar hooks sem autorizacao.
Depois, atualizar gitlink no superproject e verificar SHAs remotos e locais
em ambos os repos. Manter mudancas alheias intactas.

## 12. Status e historico

| Data | Evento | Estado |
|---|---|---|
| 2026-10-12 | Plano criado a partir dos requisitos revisados do operador e leitura do baseline. | MN0-MN6 pendentes; nenhum codigo alterado. |
| 2026-10-12 | Revisao conjunta: contratos de geracao, retomada, concorrencia, janela automatica, tools e dependencias entre planos explicitados. | MN0-MN6 continuam pendentes. |
| 2026-10-12 | Issue 0011 registrada como pre-requisito independente; plano assume separacao skills/comandos corrigida e atualiza custo conjunto. | MN0 depende do aceite da issue; runtime nao alterado. |
| 2026-10-12 | Operador autorizou MN0–MN2; contratos, storage local e operações implementados e verificados. | MN0–MN2 concluídos; MN3–MN6 pendentes. |
| 2026-10-12 | Operador autorizou MN3; toggle local CAS, reserva por projeto, pré-filtro de novidades e status implementados. | MN0–MN3 concluídos; MN4–MN6 pendentes. |
| 2026-10-12 | Operador autorizou MN4; HTTP Navigator, progresso, settings, CLI de grafo, clientes e leitura exata das tools implementados e verificados. | MN0–MN4 concluídos; MN5–MN6 pendentes. |
| 2026-10-12 | Operador autorizou MN5; rota única `/memory-navigator`, workspace do grafo, detalhe e ações Dream implementados; rotas e handlers antigos removidos. | MN0–MN5 concluídos; smoke integrado e documentação pendentes. |
| 2026-10-12 | Operador autorizou MN6; matriz integrada, typechecks, smokes Graphify/SQLite, segunda auditoria, documentação e capabilities regeneradas. | MN0–MN6 concluídos; evidências e limites no relatório de execução MN6. |

Ao executar, registrar por fase: data, arquivos, contratos alterados, testes,
resultados, limites e commit quando autorizado. MN0–MN6 foram concluídos; as
alterações desta execução permanecem no workspace, sem commit ou push.

### Gate MN0 — 2026-10-12

Contratos aprovados pela solicitação de execução e registrados na revisão MN0
da ADR 0021 antes das alterações de runtime. Issue 0011 implementada em
`8d984fa86ab2` (fork) / `5f425d45e492` (superproject), com testes de command,
ACP e HTTP registrados no plano da issue. Budgets: dez lotes/200 análises/30
minutos por autorização; inventário máximo de 10.000 fontes. Gerações antigas
são retidas; delete informa limpeza física pendente. HTTP permanece em MN4.

## 13. Execução MN0–MN2 — 2026-10-12

### Entrega e evidências

- MN0: contratos fechados na revisão da ADR 0021 antes do runtime; referências
  0014/0015/0016 atualizadas. A evidência da issue 0011 está no gate acima.
- MN1: `project-storage.ts` e a autoridade de `runtime.ts` resolvem a cápsula
  registrada por Projects. Memory, Dream, CLI, HTTP existente, tools, recall
  e Explorer compartilham `.positronic/memory` do projeto. Leituras sem grafo
  não criam storage; global e cápsulas não registradas falham explicitamente.
  Adapters têm leases fechados, schemas, paths confinados e arquivos privados.
- MN2: `graph-operations.ts` implementa create/update/delete/recreate, CAS,
  confirmação contextual, idempotência, reservas duráveis, staging, lotes,
  budgets por autorização, recuperação e publicação por manifest.
  O pipeline atualiza nova evidência da mesma sessão com CAS, preservando
  edições humanas. Revisões/cursores públicos incluem a geração.
- Retomada explícita com base alterada falha com conflito; um novo update
  reinicia staging obsoleto sem perder mutações técnicas. Retries durante
  processamento/publicação retornam a operação original sem novo orçamento.
- Cobertura incompleta nunca substitui o grafo anterior. Fallback com todas
  as fontes processadas pode publicar com `degraded: true`; esse campo indica
  qualidade degradada e não deve ser apresentado como reconstrução plena.
  Métricas ausentes do provider aparecem como análises não medidas.
- Delete troca apenas a publicação e descarta a retomada de staging anterior.
  Settings, coordinator, fontes e Workshop são preservados. Gerações antigas
  ficam retidas e `cleanupPending` é explícito para recuperação/leitores.

### Verificação executada

| Verificação | Resultado |
|---|---|
| Runtime Memory/Dream, candidatos, pipeline, análise, recall, tools, operações e HTTP Graphify | 58 testes passaram. |
| CLI real em processos isolados, Graphify e SQLite | 2 testes passaram. |
| HTTP existente com backend SQLite explícito | 10 testes passaram. |
| `@positronic/memory-graphify` | 19 testes passaram. |
| `@positronic/memory-explorer` | 2 testes passaram. |
| `@positronic/projects` | 123 testes passaram. |
| `@positronic/skill-workshop` | 28 testes passaram. |
| Regressões da TUI Memory existente | 10 testes e 2 snapshots passaram. |
| Typecheck focado | 13 pacotes passaram. |
| Capabilities | Fontes TSDoc regeneradas; check passou. |

A execução conjunta final das dez suites de opencode terminou com 60 testes
aprovados, zero falhas e 452 assertions; inclui os dois testes CLI acima.
`git diff --check` passou no superproject e no submodule.

Os testes cobrem isolamento A/B com mesmo ID, subdiretório, cápsula aninhada,
restart, corrupção, symlinks, ausência de fallback HOME/global, permissões,
fontes paginadas, multilote, no-op sem análise, edição humana, supressões,
CAS, alteração de fontes, cancelamento, owner morto, budgets, degradação,
falhas antes/depois da troca do manifest, replay e leitores da geração antiga.
Análise usa providers simulados; não houve consumo de LLM real.

### Limites e sequência

MN3 concluiu o toggle local com revisão CAS e gate automático sob reserva
compartilhada; `dream.enabled` global deixou de controlar execução. Status
expõe elegibilidade, janela, última verificação e última atualização. A rodada
focada passou com 57 testes em sete suites, incluindo CLI e HTTP; a suíte de
storage/candidatos foi repetida após os ajustes de recuperação (31 testes).
Typecheck de `packages/opencode`, verificação das capabilities e `git diff --check`
passaram. Os testes usam providers simulados, sem chamadas LLM reais.
MN4 entregou os novos endpoints/clientes/ações CLI de grafo, conforme os
contratos da ADR e as evidências da seção 14. MN5 e MN6 estão concluídas; o
smoke automatizado do Navigator, a matriz, os limites e as evidências finais
estão no [relatório de execução MN6](../reports/POSITRONIC_MEMORY_NAVIGATOR_EXECUTION_2026-10-12.md).
Não houve migração ou descarte de dados do HOME, nem commit ou push nesta execução.

## 14. Execução MN4 — 2026-10-12

> Registro do estado no fechamento de MN4. A sequência pendente descrita
> abaixo foi concluída em MN5–MN6; consulte a seção 15 e o relatório final.

### Entrega e contratos

- Schemas e handlers HTTP em `groups/memory.ts` e `handlers/positronic.ts`
  expõem `GET /memory/navigator/status`, `POST /memory/graph/operate`,
  `GET /memory/graph/operations/:id` e `POST /dream/project/settings`, sob
  `/experimental/positronic`. Requests não aceitam caminho de storage.
- `graph-operations.ts` exporta o schema de request e budgets. `navigator.ts`
  define status e progresso público limitado, sem inventário de fontes ou
  identidade do worker. Status diferencia ausência/publicação, revisões de
  grafo/settings, elegibilidade, janela, operação e diagnóstico.
- `Dream.submitOperation` persiste a submissão antes de responder 202 e
  mantém o worker no scope da instância. A admissão e entrega ao worker são
  protegidas contra cancelamento do request; o worker continua cancelável
  pelo lifecycle da instância. Polling retorna progresso durável,
  resultado, métricas, budget, degraded, resumable, auditFailed e cleanupPending.
  Replay devolve o operationID original; retomada mantém o contrato de chave
  nova, ação original, revisão base e novo budget do domínio.
- HTTP valida o projectKey contra a cápsula canônica do contexto servidor,
  além das permissões de leitura/escrita/destruição/Dream. Operação de outro
  projeto retorna 404; pedido de escrita com projeto divergente retorna 403.
  Confirmação contextual e CAS são validados pelo domínio. Mapeamento
  400/403/404/409/503 permanece explícito, incluindo conflito por busy.
- Settings responde apenas após persistência e informa `settingsRevision` e
  `auditFailed`. Auditoria de toggle registra metadados do resultado; falha
  posterior à gravação também fica explícita em operações de grafo.
- CLI técnica acrescenta `memory graph status`, `memory graph operation <id>`
  e `memory graph operate <create|update|delete|recreate>`. Exige chave
  idempotente, oferece revisão/base, retomada e budgets; delete/recreate exige
  confirmação de ação/projeto/revisão. Operação parcial/falha não sai como
  sucesso. `dream enable/disable` preserva CAS e informa falha de auditoria.
- Cliente TUI usa somente `api.request`; `types.ts` reutiliza os novos tipos
  gerados de `@opencode-ai/sdk/v2/types`. `api.ts` oferece status, submissão,
  polling, settings e subgrafo sem centro inicial; preserva códigos HTTP
  inclusive em respostas de erro sem JSON. Nenhum controle humano foi
  acrescentado nesta fase.
- SDK JavaScript regenerado pelo script oficial. `packages/client` também
  foi regenerado; seu contrato Protocol não inclui esta extensão experimental
  e não produziu diferenças nos arquivos gerados.
- Tools legadas e V2 mantêm os três nomes registrados. `memory_retrieve`
  aceita `id` para leitura exata contextual e retorna revisão CAS; CLI/HTTP
  get/query continuam oferecendo nó completo/paginação. `memory_traverse`
  entrega nós de origem/destino, conteúdo, revisão e proveniência em uma
  geração, com autorização adicional de `memory_retrieve`, limite de vinte
  nós e indicação de destinos ausentes/truncamento. Descrições técnicas
  atualizadas sem criar uma tool `memory_get`.
- Apresentação limitada preserva proveniência mínima e informa
  `contentTruncated`, `metadataTruncated`, nós omitidos e truncamento agregado.
  Conteúdo continua cercado como dado não confiável, escapado e sem controles
  de terminal. Fontes TSDoc atualizadas e capabilities regeneradas.

### Verificação

| Verificação | Resultado |
|---|---|
| Oito suites runtime/candidatos/pipeline/análise/recall/tools/operações | 50 testes passaram. |
| HTTP real com Graphify | 13 testes passaram. |
| HTTP real com SQLite explícito | 13 testes passaram. |
| CLI real, processos isolados e restart, Graphify + SQLite | 2 testes passaram. |
| `@positronic/memory-graphify`, incluindo apresentação limitada | 19 testes passaram. |
| TUI existente e novo cliente Navigator | 12 testes e 2 snapshots passaram. |
| Typecheck focado e SDK/client | 13 pacotes do wrapper, SDK JavaScript e client passaram. |
| Capabilities e whitespace | Regeneração/check e `git diff --check` passaram. |

Cobertura HTTP inclui default/ausência sem criar grafo, persistência/CAS do
toggle, manual com Dream desligado, create/recreate sem fontes, update no-op,
delete confirmado, replay/divergência, isolamento de operationID, budget
inválido, permissões negadas, busy/progresso queued, corrupção, destinos exatos
das tools e auditoria indisponível após commit. Os testes técnicos cobrem
proveniência/revisão, proibição de ler destinos sem permissão de retrieve e
os parâmetros/respostas das tools V2. Fixtures/LLMs simulados; nenhum consumo
de LLM real ou descarte de dados preexistentes.

MN5 permanece responsável pela tela `/memory-navigator` e suas confirmações,
incluindo a perda de nós técnicos na recriação. Smoke humano da nova tela,
matriz integrada completa e documentação geral de produto seguem em MN6.
Commits MN4: `db9aadc7c302` no submódulo e `c7f13c6f39cb` no superproject;
publicados em `fork-tracking-main` e `main`, respectivamente. O primeiro
pre-push falhou em typecheck de `console-support`/`console-app`, fora do escopo;
após autorização para bypass desse hook, o typecheck focado de 13 pacotes passou.

## 15. Execução MN5–MN6 — 2026-10-12

MN5 substituiu as rotas humanas Memory/Dream pela entrada única
`/memory-navigator`, com grafo, detalhe somente leitura, ações de ciclo de vida,
estado/progresso e toggle de Dream do projeto. MN6 executou a matriz integrada,
smokes com os backends Graphify e SQLite, auditoria de lifecycle/concorrência,
atualização dos guias e ADRs, e regeneração das capabilities a partir das fontes
TSDoc. O relatório registra comandos, resultados, mapeamento MN-R01..MN-R12 e
limites remanescentes. Nenhuma migração de dados ou chamada a provider pago foi
realizada. Alterações MN5/MN6 estão no workspace, sem commit ou push.

## 16. Correção da issue 0012 — contexto de projeto (2026-10-12)

O teste com o `SDKProvider` real reproduziu GET/POST sem query/header de
diretório. A estratégia executada corrigiu o helper compartilhado, adicionou
seleção explícita de projetos registrados por `p` e atribuiu lifecycle próprio
a cada seleção. A tela preserva o erro original quando status não está
disponível. O estado aberto do registry não define contexto ativo.

- O helper envia `directory` codificado e preserva contexto explícito,
  autenticação, headers, método, body e signal.
- Status, grafo, polling, operações e settings compartilham a seleção.
  Troca/fechamento aborta o controller anterior e ignora respostas atrasadas.
- A autoridade do servidor, isolamento, CAS e confirmações contextuais
  permanecem exigidos. Selecionar não submete consolidação.
- Foram auditados todos os consumidores de `api.request`; projetos/skills
  também têm cobertura de query no servidor real. Heartbeat mantém sua
  resolução global definida pelo servidor; Goal mantém a autoridade da sessão.
- Typechecks dos pacotes afetados, testes TUI/HTTP nos dois backends e smoke
  interativo via tmux foram executados. A suíte ampliada registrou uma falha
  independente em Schedule, detalhada no relatório.

Evidências e comandos: [relatório da correção](../reports/POSITRONIC_MEMORY_CONTEXT_FIX_2026-10-12.md).
Implementação no workspace, sem commit ou push. O smoke usou dados sintéticos
temporários e não chamou provider LLM.

## 17. Plano e execução: seleção inicial do Navigator (2026-10-13)

### Diagnóstico reavaliado

- O Navigator iniciava com seleção vazia e consultava status usando o contexto
  do cliente, mesmo quando o registry possuía um projeto aberto. Selecionar
  novamente com `p` corrigia o contexto porque enviava a raiz registrada.
- `summary.open` identifica o projeto aberto no servidor; a TUI deve usar
  `summary.projectRoot`, não o caminho da cápsula `.positronic`, como
  `directory` em status, grafo, operações, polling e settings.
- As seis falhas durante a primeira tentativa de correção não demonstravam
  race no Solid `Show`: o mock comparava a URL inteira com `endsWith`, ignorava
  rotas com `?directory=...` e respondia `{}`. O acesso a `eligibility.pending`
  falhava por payload incompleto. A renderização original foi restaurada.
- `Last checked never` representa ausência de verificação Dream, não ausência
  de acesso humano ao grafo. Abrir o Navigator não altera esse checkpoint.

### Plano de ação executado

| Etapa | Ação | Resultado |
|---|---|---|
| AS1 | Confirmar contratos do registry e reproduzir falhas dos mocks. | Concluído; causa identificada por inspeção e teste. |
| AS2 | Consultar projetos antes do status e selecionar o único aberto; usar projeto único como fallback. | Concluído; múltiplos candidatos sem escolha inequívoca exigem picker. |
| AS3 | Preservar workspace keyed por seleção, autenticação e cancelamento inicial/por projeto. | Concluído; fechamento e troca ignoram respostas antigas. |
| AS4 | Corrigir mensagens, sobreposição de linhas no picker e testes por pathname/query. | Concluído; mocks rejeitam rotas inesperadas em vez de retornar `{}`. |
| AS5 | Executar regressões, typecheck, suíte ampliada e atualizar documentação existente. | Concluído; resultados abaixo. |

### Verificação e limites

- `bun test test/feature-plugins/positronic/memory-context.test.tsx test/feature-plugins/positronic/memory-workspace.test.tsx`:
  19 testes passaram, incluindo projeto aberto entre vários, projeto único
  fechado, ambiguidade, registro vazio, retry, fechamento e respostas tardias.
- Verificação final incluindo `memory-flows.test.tsx`: 21 testes passaram;
  a asserção de erro de conexão voltou a exigir a mensagem completa.
- `bun run typecheck` em `packages/tui`: passou.
- `bun run test` em `packages/tui`: 531 passaram, 1 skip e 1 falha já conhecida
  em `schedule detail shows stale approval and the reauthorization step`,
  fora dos arquivos alterados. A suíte completa não está verde.
- `bun run docs:capabilities:check`: passou; os contratos técnicos gerados
  não mudaram. `git diff --check`: passou.
- Validação realizada com renderizador OpenTUI e SDKProvider nos testes; esta
  execução não incluiu smoke humano no terminal ou servidor real.
- Não houve alteração de storage, migração, chamada LLM, commit ou push.

Esta revisão substitui a frase da seção 16 de que o estado aberto não define
contexto ativo: ele agora orienta a seleção inicial da TUI, sem substituir a
autorização do servidor nem modificar o projeto aberto quando `p` escolhe
outro grafo para inspeção.
