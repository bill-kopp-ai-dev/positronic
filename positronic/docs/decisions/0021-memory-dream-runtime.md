# ADR 0021 — Memory contextual, Dream durável e recall opcional

- **Status:** Accepted historically; global storage, authority and surfaces superseded in part by [ADR 0022](./0022-global-memory-evidence.md)
- **Date:** 2026-10-12
- **Phase:** fechamento F2.3/F2.4/F2.5
- **Deciders:** operador (solicitação de execução do plano) + agente
- **Complements:** ADRs 0013, 0014, 0015, 0016

A solicitação do operador autoriza executar o plano Memory + Dream de 2026-10-12,
incluindo suas mudanças de contrato. Esta decisão precede as alterações de runtime.

Memory usa `MemoryRef = {context, id}`. Revisões são tokens opacos persistidos por
mutação; dados v1 têm revisão determinística até a primeira escrita. CAS é
verificado dentro do lock/transação. Criação pública exige `ifAbsent`; atualização
e exclusão exigem `expectedRevision`. Arestas permanecem no contexto da origem.
Busca lexical literal normaliza acentos e exige todos os termos; a ordem é
updatedAt descendente e ID ascendente. `kinds: []` não retorna nós. Cursores são
vinculados ao contexto, filtros e snapshot e falham após mutação.

O backend é escolhido pela configuração global no startup, sem failover. Graphify
continua default; SQLite é explícito. Adapters pertencem ao escopo do processo.
Configuração inválida impede escrita, com diagnóstico, sem afetar a política de
fallback de configuração das demais features.

Dream usa schema v2, runID e coordenação por HOME entre processos. Checkpoints
identificam projeto, sessão e fingerprint. Planos de escrita precedem efeitos;
retries usam o plano persistido. Workshop aceita chave idempotente opcional:
mesma chave/payload retorna a proposta anterior; divergência gera conflito.
Contadores medem evidências únicas. Migração conserva dados v1 como legado sem
revisão verificada, sem inventar histórico ou produzir propostas novas.
Intervenções humanas são protegidas por CAS e supressões individuais duráveis.
Resultado terminal é success/partial/failed/cancelled, com degraded independente.

Explorer continua somente leitura. TUI acessa o servidor autenticado para todas
as views; edição usa Memory. Subgrafo contextual possui no máximo 15 nós/20
arestas, com layout puro em células separado do renderer e fallback de lista.

Substituímos a proibição absoluta de recall implícito da ADR 0016 por recall
lexical opcional, desligado por default e ativado explicitamente no HOME. O
conteúdo é referência não confiável, serializado e limitado, nunca política.
Contexto deriva da sessão; deny aplica a leitura, proveniência e diagnóstico.
Tools não escolhem livremente projetos e não expõem exclusão ou Dream run.
Mutações globais e destrutivas requerem acknowledgement contextual validado no
servidor. Audit registra metadados, sem conteúdo ou transcripts. A política
permissiva não promete impedir um agente com shell de invocar a CLI.

Os gates e evidências permanecem no plano; aceitar esta decisão não declara
implementação, testes, smokes ou fechamento concluídos. Não autoriza commit/push.

## Revisão MN0 — Memory Navigator (2026-10-12)

O operador autorizou MN0, MN1 e MN2 do plano Memory Navigator. Este contrato
substitui storage por HOME, migração experimental e memória global descritos
acima. Journal, sessões e Workshop conservam seus contratos independentes.
Reutilizamos os adapters, FileLock, CAS, ledgers e pipeline existentes; as
referências de forks em OPENCODE_FORKS_RESEARCH não oferecem o protocolo de
gerações necessário. Não introduzimos dependências ou uma nova ADR.

A autoridade resolve uma cápsula registrada por Projects e sua raiz real.
Subdiretórios convergem à cápsula ancestral mais próxima; uma cápsula aninhada
não registrada bloqueia a resolução, impedindo atribuição ao projeto pai.
Global, caminhos arbitrários e componentes symlink são recusados. Leituras
não criam grafo. O backend continua definido no startup, sem failover; o
caminho SQLite antigo é depreciado e não pode desviar o storage do projeto.

Layout versionado: `.positronic/memory/{settings.json,manifest.json,
coordinator.json,operations/,generations/<uuid>/}`. Cada geração contém
`graphify/` ou `memory.sqlite` e `dream/`. Manifest v1 aponta a geração
publicada e uma revisão opaca do grafo inteiro. Settings v1 contém
`dreamEnabled`, default true, e revisão; corrupção bloqueia execução.
Desde MN3, a antiga opção global `dream.enabled` não controla ciclos: o gate
efetivo é local ao projeto. O toggle exige revisão esperada e compartilha o
lock com a reserva automática. Coordinator v1 persiste
`nextAutomaticCheckAt`, `lastCheckedAt`, a reserva ativa e
`lastSuccessfulUpdateAt`; a reserva registra PID/host para recuperar dono local
morto. Esses dados sobrevivem a delete/rebuild. O status também considera a
última publicação manual registrada em `operations/`.
Cada instância mantém um único coordenador scoped. Checks sem novidades avançam
a janela sem criar operação, e falhas preservam checkpoints pendentes até a
próxima janela. Execuções manuais continuam permitidas com o toggle desligado.

Criar, atualizar e recriar usam staging com grafo e checkpoints juntos.
Atualizar copia a geração publicada; recriar começa com checkpoints vazios.
Fontes são fixadas por ID/fingerprint/updatedAt; a mesma elegibilidade exclui
ativas e recentes, inclusive na reconstrução. Uma fonte alterada, removida ou
reativada impede publicação completa. Desde a correção da issue 0010, criar
sem fontes publica uma geração vazia; recriar sem fontes conserva o grafo
existente e retorna `no-sources`. Atualizar sem novidades retorna `no-op`
sem chamar análise. Atualizações parciais preservam
staging e ledgers, retomados pela chamada seguinte ou por referência explícita.
Se uma mutação técnica invalidar a base, retomada explícita retorna conflito;
um novo update reinicia staging sobre a base atual. Fallback com cobertura
integral pode publicar com `degraded: true`, expondo a qualidade degradada.

Cada autorização de execução/retomada permite no máximo dez lotes, 200 análises
e 30 minutos, limitados também pelos budgets por lote. Output agregado é
`maxAnalysisCalls * maxOutput` tokens; input agregado é
`maxAnalysisCalls * maxInput` caracteres. Não prometemos um teto monetário sem
preço conhecido do modelo: o contrato expõe chamadas/tokens, custo observado e
análises não medidas. O inventário inicial admite até 10.000 fontes; excesso
impede publicação e exige um novo pedido com escopo/budget revisto. Budget
esgotado produz partial, conserva staging e exige nova autorização limitada.

Uma operação exclusiva usa FileLock por projeto, com recuperação de owner
morto. Mutações técnicas usam esse mesmo lock e retornam busy imediatamente.
Leituras fixam a geração por request. Adapters SQLite são fechados ao terminar
cada lease; arquivos abertos não são substituídos. Gerações antigas são
retidas para leitores e recuperação; coleta física é adiada. Delete remove
somente a publicação, torna staging anterior irretomável e informa limpeza
pendente; não apaga fontes, settings, coordinator nem Workshop.

O registro de operação precede efeitos, inclui ação, projeto, geração/revisão
base, fontes, lotes, consumo, fase e resultado. Publicação grava intenção
durável, valida CAS da base e renomeia manifest atomico, depois confirma o
registro. Recuperação reconhece a geração/revisão já publicada e não repete
efeitos. Escritas técnicas avançam conservadoramente graphRevision antes do
efeito, invalidando planos mesmo se houver crash. Cursores e revisões públicas
de nós contêm geração e falham após substituição,
inclusive se o conteúdo é idêntico. Ledgers e supressões persistem os tokens
internos do adapter; as interfaces técnicas vinculam esses tokens à geração
capturada por request, impedindo replay de planos de uma geração anterior.

Contratos HTTP fechados para MN4: os quatro caminhos da seção 5 do plano;
operate recebe `action`, `projectKey`, `idempotencyKey`, `expectedRevision`,
`confirmation` (ação/projeto/revisão) para delete/recreate e, na retomada,
`resumeOperationID` e novo budget. Replay devolve a operação original; chave
divergente retorna conflito. Operações são consultadas no projeto autorizado,
com ID de outro projeto retornando ausente. Ausência de projeto é um erro
explicativo, nunca global. Status separa graphRevision/settingsRevision,
published/absent, progresso, degraded e limpeza pendente. Erros mantêm o
mapeamento 400/403/404/409/503 definido no plano.

O contrato do agente mantém retrieve/upsert/traverse e leitura exata técnica
por MemoryRef + revision, com destinos/proveniência limitados explicitamente.
Recall consulta apenas sessão/projeto. Conteúdo permanece não confiável.
As descrições e transportes novos pertencem a MN4, o workflow a SW0.

## Revisão MN5–MN6 — Navigator e verificação integrada (2026-10-12)

MN5 concluiu `/memory-navigator` como única rota humana Memory/Dream. A TUI usa
somente a API autenticada do servidor, mostra status e overview bounded com
componentes desconectados, e submete create/update/delete/recreate com confirmação,
progresso e retomada pela ação original. Filtros, edição de nós, abas Dream e
Suggestions não são superfície humana. O toggle Dream usa settingsRevision CAS.

MN6 executou a matriz focada de Runtime/HTTP/CLI, Graphify, SQLite, Explorer,
Workshop e TUI, além do typecheck dos 13 packages e dos smokes loopback por
backend. Evidências, comandos e limites cross-host ficam no
[relatório MN6](../reports/POSITRONIC_MEMORY_NAVIGATOR_EXECUTION_2026-10-12.md).

## Correção do contexto HTTP — issue 0012 (2026-10-12)

O helper `api.request` preserva o diretório da TUI por query codificada;
diretório explícito em query/header tem prioridade sobre o default do cliente.
No contexto global, `p` permite selecionar um projeto registrado no servidor.
Marcar um projeto como aberto no registry não altera essa seleção. O servidor
continua responsável pela cápsula, identidade e autorização; não há memória
global nem fallback para outra cápsula.

A seleção define o contexto de todas as leituras, polling, operações e settings
do Navigator. Cada seleção tem lifecycle próprio, aborta requisições ao sair e
descarta respostas atrasadas. Falhas de status preservam o diagnóstico original
quando uma ação é tentada. Evidências e limites estão no
[relatório da issue 0012](../reports/POSITRONIC_MEMORY_CONTEXT_FIX_2026-10-12.md).

## Criação sem sessões — issue 0010 (2026-10-13)

O operador autorizou executar o [plano de correção](../plans/closed/POSITRONIC_MEMORY_EMPTY_CREATE_FIX_PLAN.md).
Uma cápsula registrada pode inicializar o grafo mesmo sem sessões elegíveis.
`create` publica uma geração vazia com revisão nova e resultado `published`,
sem análise LLM; updates posteriores podem populá-la. A publicação conserva
lock, CAS, intenção durável, auditoria e recuperação do fluxo existente.
Os artifacts dos adapters são materializados antes de selar a geração.
Leituras em projeto sem grafo continuam sem efeitos de inicialização.

## Contrato global aprovado — MG0 (2026-10-13)

A [ADR 0022](./0022-global-memory-evidence.md) substitui o contrato de
particionamento, autoridade, proveniencia e storage. Os registros acima
preservam a descricao e as evidencias do runtime contextual anterior. O corte
global e a matriz de validacao MG6 estao concluidos.
