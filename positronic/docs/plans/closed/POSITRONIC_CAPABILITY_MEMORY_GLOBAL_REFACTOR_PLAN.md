# Plano de refatoracao - Memoria global do agente e Memory Navigator

| Campo | Valor |
| --- | --- |
| Data | 2026-10-13 |
| Status | MG0–MG6 implementadas; validacao, corte e limitacoes finais registrados no relatorio MG6 |
| Capabilities | `experimental.positronic.memory.*`, Dream, recall e `/memory-navigator` |
| Objetivo | Um unico grafo global do agente, persistido em `$POSITRONIC_HOME/memory`, com proveniencia e autorizacao por evidencia |
| Caminho padrao | `/home/bill/.positronic/memory`, quando `$POSITRONIC_HOME=/home/bill/.positronic` |
| Dependencias | Projects, Policy, Session, Memory Graphify/SQLite, Skill Workshop e servidor existente |
| Publicacao | Este plano nao autoriza commit, push ou exclusao de storage |

## 1. Motivacao e decisao proposta

O Positronic e um agente persistente que alterna entre projetos, inclusive em
Docker e via cliente remoto, sem mudar o diretorio do processo. A memoria deve
acompanhar o agente, relacionando experiencias de diferentes projetos.

A refatoracao anterior isolou fisicamente os grafos em
`<projeto>/.positronic/memory`. Esta proposta substitui esse contrato por um
unico grafo global. Projetos continuam como origem e filtro de conhecimento,
nao como bancos independentes ou requisito para abrir o Navigator.

Nao executar rollback literal: preservar CAS, auditoria, leases de adapters,
staging, manifest atomico, checkpoints, supressoes e recuperacao de operacoes.

Separar tres conceitos:

1. **Persistencia:** um unico armazenamento e uma publicacao global.
2. **Proveniencia:** evidencias identificam projeto, sessao, revisao e origem.
3. **Autorizacao:** estar no mesmo grafo nao concede acesso a todo o conteudo.

Grafo global nao significa que convencoes de um projeto sejam regras universais.
Uma conclusao contextual deve manter sua origem, validade e eventuais conflitos.

## 2. Evidencias e limites do diagnostico

| Ponto verificado no codigo | Consequencia |
| --- | --- |
| `memory/runtime.ts`: `Authority.project()` cria `ProjectStorage`; contexto global e recusado | Storage e runtime precisam de autoridade global explicita |
| `memory/project-storage.ts`: raiz em `owner.projectRoot/.positronic/memory` | O caminho nao pode continuar derivado do projeto ativo |
| `dream.ts`: execucao/coordenacao vinculadas a `InstanceState` e propriedade via `session.directory` | Alternar projeto nao deve definir o universo de fontes nem criar outro coordenador |
| `memory/candidates.ts`: candidatos sao sessoes com transcript, idade, atividade e checkpoints | Centralizacao nao passa a ler arquivos automaticamente |
| `memory/dream-pipeline.ts`: ate 12 entidades e uma observacao por sessao | Poucos nos podem resultar do extrator, de deduplicacao ou de poucas fontes |
| TUI `memory/api.ts`: solicita `nodeLimit: 15`, `edgeLimit: 20` | Contagem do subgrafo visivel nao prova o tamanho total do grafo |
| `memory-graphify/schema.ts`: contexto global nao admite `projectKey/sessionID` no contexto | Proveniencia precisa de schema proprio; nao adicionar campos incompatíveis ao contexto global |
| ADR 0021 e correcao da issue 0010 | Criar sem fontes ja publica grafo vazio; preservar durabilidade dessa correcao |

Nao tomar a contagem de sete nos da imagem como prova de inventario completo,
nem atribuir titulos ou origem de sessoes a testes sem consultar evidencias.
Este e um ambiente de desenvolvimento: o operador dispensou a preservacao dos
grafos experimentais existentes. Nao ha requisito de importar seu conteudo.

### Referencias

- [Regras do projeto](../../AGENTS.md).
- [ADR 0014 - Memory Graphify](../decisions/0014-memory-graphify.md).
- [ADR 0015 - Dream](../decisions/0015-dream-system.md).
- [ADR 0016 - Explorer](../decisions/0016-memory-explorer.md).
- [ADR 0021 - Memory/Dream runtime](../decisions/0021-memory-dream-runtime.md).
- [Plano Memory Navigator anterior](./POSITRONIC_CAPABILITY_MEMORY_NAVIGATOR_REFACTOR_PLAN.md).
- [Plano Memory/Dream anterior](./POSITRONIC_CAPABILITY_MEMORY_DREAM_PLAN.md).
- [Plano da workflow skill](./POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md).
- [Correcao de create vazio](./POSITRONIC_MEMORY_EMPTY_CREATE_FIX_PLAN.md).
- Contratos gerados em `../capabilities/`, a regenerar na implementacao.

## 3. Escopo e marcos

### Marco A - Refatoracao obrigatoria

- Unico grafo global Graphify ou SQLite, sem bancos ativos por projeto.
- Proveniencia tipada, identidades globais e evidencias compartilhadas.
- Coleta incremental de sessoes de todos os contextos autorizados.
- Coordenador Dream global independente de instancia/diretorio de projeto.
- HTTP, CLI, tools, recall e TUI adaptados ao contrato global.
- Inicializacao limpa do grafo global, sem importar grafos locais existentes.
- Navegacao global, filtros, busca e contagem honesta de cobertura.

### Marco B - Ampliacao de fontes, posterior e separadamente autorizada

Indexar arquivos/documentacao e melhorar extracao de fatos, decisoes e relacoes.
Este marco e necessario para uma memoria que represente o conteudo dos repositorios,
mas nao e implementacao implicita do Marco A. Centralizar transcripts nao resolve
ausencia de conhecimento dos arquivos.

Nao prometer um no por arquivo, nem uma contagem minima como criterio de qualidade.
Nao incluir embeddings, novo backend, varredura irrestrita do HOME, daemon novo,
alteracao de Journal/Goals/Schedule ou migracao dos bancos de sessoes neste plano.

## 4. Requisitos verificaveis

| ID | Requisito |
| --- | --- |
| MG01 | Abrir Navigator sem projeto ativo ou registry preenchido |
| MG02 | Persistir somente no HOME do servidor, nao no HOME do cliente |
| MG03 | Nao ler/gravar grafos locais como fallback apos o corte global |
| MG04 | Registrar origem e revisao de cada evidencia no novo grafo |
| MG05 | Isolar autorizacao de leitura, escrita, travessia e proveniencia |
| MG06 | Coletar sessoes autorizadas de varios projetos e sessoes globais |
| MG07 | Nao atribuir uma sessao inteira ao ultimo projeto aberto |
| MG08 | Manter uma operacao mutante global exclusiva e Dream global unico |
| MG09 | Preservar CAS, idempotencia, recuperacao e cursores vinculados a geracao |
| MG10 | Iniciar storage global sem importar grafos/checkpoints antigos nem apagar fontes |
| MG11 | `p` filtra a view; nao troca banco nem altera o registry |
| MG12 | Separar contagem global autorizada, resultado filtrado e subgrafo visivel |
| MG13 | Mostrar fontes sem dados, recentes, ativas, limitadas e indisponiveis |
| MG14 | Recall prioriza projeto ativo, mas pode complementar com evidencias autorizadas externas |
| MG15 | Delete/recreate globais exigem confirmacao inequívoca e nao seguem filtro visual |

## 5. Storage global e configuracao

Layout proposto, versionado e confinado:

```text
$POSITRONIC_HOME/memory/
  settings.json
  manifest.json
  coordinator.json
  operations/
  generations/<uuid>/
    graphify/ OU memory.sqlite
    evidence/                 # indice duravel de evidencias e suportes
    dream/                    # checkpoints, ledgers e historico da geracao
```

Representacao escolhida na MG1: arrays independentes no documento Graphify
global schema 3 e tabelas normalizadas no SQLite, comprometidos atomicamente
com os nos e suportes. O indice integra o artifact do backend, substituindo
o diretorio `evidence/` ilustrativo; ambos mantem o mesmo contrato publico. Nao usar uma unica propriedade metadata sobrescrita
como substituto de uma relacao de multiplas evidencias.

- Resolver HOME pela configuracao global existente do Positronic.
- Caminho do cliente ou `directory` enviado no request nao determina storage.
- Reutilizar guardas de caminhos, arquivos privados e escrita atomica.
- Validar HOME canonico; tratar criacao da raiz ainda inexistente sem desativar
  verificacoes de symlink/confinamento. Diretorios `0700`, arquivos `0600`.
- Graphify continua default; SQLite explicito, sem failover silencioso.
- Adapter Graphify usa um contexto logico global; filtros de projeto nao podem
  criar bancos fisicos por projeto.
- Configuracao invalida/corrupcao produz diagnostico bloqueante, nao banco vazio.
- Leituras sem manifest publicado nao inicializam memoria.
- Em Docker, HOME pertence a volume persistente; reiniciar container conserva
  estado. HOME diferentes nao compartilham coordenacao nem grafos.
- Nao substituir ou excluir bancos abertos; leases por request e geracoes
  antigas retidas ate que uma coleta fisica segura seja implementada.

## 6. Schema, identidade e proveniencia

### 6.1 Contrato alvo

Separar `GraphContext = global` de `Origin` e `ViewFilter`.
Todos os nos operacionais pertencem ao grafo global. Projeto/sessao deixam de
ser particoes fisicas e passam a identificar origem das evidencias.

Definir schemas versionados para:

- `Origin`: tipo `session`, `file` reservado ou `manual`; identificador
  estavel; `projectKey` opcional; sessao/mensagem quando disponiveis.
- `Evidence`: ID, origem, fingerprint, instante observado, estado de validade
  e referencia ao suporte. Nao persistir transcript integral por padrao.
- `Support`: liga evidencia a no/aresta com proveniencia e controles de acesso.
- `ViewFilter`: projetos, fonte, kinds, texto e cursor; nao e autoridade.
- `Coverage`: contadores autorizados de fontes e estado de limitacao.

IDs de observacoes incorporam origem estavel e sessao, nao apenas nome/titulo.
Entidades compartilhadas usam identificacao deterministica com dominio/tipo:
igualdade lexical sozinha nao autoriza fusao de conceitos ambiguos.
Nao implementar conversao de IDs dos grafos antigos.

### 6.2 Evidencias compartilhadas e conflitos

Um conceito pode ter suportes dos projetos A e B, sem sobrescrever a evidencia
de A ao analisar B. Rotulos e descricoes compartilhadas tambem precisam de
projecao autorizada; nao deixar uma descricao privada no no publico.

Retratar evidencia nao significa apagar automaticamente o conceito. Remover
so o suporte autorizado e preservar suportes independentes. Nos/arestas sem
suporte so podem ser coletados conforme regra explicita; escritas humanas
precisam de suporte manual e protecao contra rebuild.

Preservar decisoes divergentes como observacoes contextualizadas. Nao sintetizar
uma conclusao universal por simples frequencia de entidades ou frictions.

### 6.3 Compatibilidade

Versionar schema publico, storage e estado Dream quando suas formas mudarem.
Nao alterar arquivos gerados do SDK manualmente. Atualizar servidor, SDK, CLI,
tools e TUI juntos, sem camada de compatibilidade com o contrato antigo.
Requests mutantes antigos devem ser recusados por validacao explicita, nunca
reinterpretados como operacoes globais.

## 7. Autorizacao e recuperacao contextual

`MemoryAccess` permanece a fronteira obrigatoria para HTTP, CLI, tools,
Explorer e recall. O ator nao escolhe seu conjunto de projetos autorizado
por body, query string ou filtro da TUI.

- Identificar principal/contexto pelo servidor; sessao ativa nao equivale a
  permissao irrestrita sobre todos os projetos.
- Reutilizar regras Policy existentes; registrar novas permissions somente
  quando faltar uma operacao semanticamente distinta.
- Projetar somente evidencias autorizadas antes de retornar conteudo,
  rotulos, arestas, contagens, cursores e diagnosticos.
- Travessia nao pode revelar nos negados por caminho intermediario.
- Aplicar permissao tambem a suporte manual e evidencias globais sem projeto.
- Limites de pagina devem contar resultados autorizados; nao devolver pagina
  vazia com falso fim quando ainda houver resultados permitidos.
- Invalidar/validar cursores quando autorizacao, filtro ou geracao mudar.
- Revogacao nao exige destruir memoria; exige parar de expo-la imediatamente.
- Auditoria registra IDs/acao/origem/resultado, nao conteudo ou segredos.
- Conteudo recuperado e referencia nao confiavel, nunca instrucao/politica.

Recall: evidencias da sessao e projeto ativo primeiro, conhecimento global
relevante e outros projetos autorizados depois. Respeitar limites totais de
nos/caracteres/tempo, deduplicar e informar proveniencia no contexto entregue.
Sem projeto ativo, recall pode consultar memoria global autorizada.
Manter habilitacao opcional existente; indisponibilidade nao interrompe o turno.

## 8. Associacao das sessoes e fontes

Coletar todas as paginas do inventario autorizado, com limites e cursor duravel.
Reconciliar as APIs de sessao legada e V2 sem processar a mesma sessao duas vezes.

Investigar o fluxo real de troca de projeto antes de modificar `owns()`:

1. Mapear a identidade persistida em Session e o contexto usado por tools.
2. Verificar se a troca abre outra sessao ou muda contexto dentro da mesma.
3. Para sessao multiprojeto, associar evidencias aos segmentos/mensagens que
   possuem contexto; nao ao diretorio inicial ou ultimo registry.open.
4. Quando origem historica nao puder ser reconstruida, preservar
   `legacy/unresolved`; nao inventar atribuicao nem ampliar sua visibilidade.

Resolver propriedade por identidade canonica de Projects, nao igualdade
literal de caminhos do host/container. `session.directory` e fallback legado
validado, nao criterio exclusivo para descoberta global.

Preservar filtros de atividade/idade para evitar analisar transcript em mutacao.
Acao manual nao remove esses filtros automaticamente. Exibir por que uma fonte
foi adiada; a ausencia de candidatos nao e erro de descoberta se for comprovada.

Checkpoint passa a identificar origem, revisao e versao do extrator. Fonte
alterada exige nova evidencia; sucesso parcial nao marca fonte como concluida.
Inventario limitado deve expor continuidade e nao anunciar cobertura completa.

## 9. Dream e operacoes globais

### 9.1 Coordenacao

Retirar o ciclo global da dependencia de `InstanceState` por projeto.
Integrar ao lifecycle do servidor existente, sem novo daemon.
Um coordenador por HOME, com lease/reserva duravel compartilhada entre processos.
Mudanca de projeto/TUI nao inicia ou reinicia ciclos.

Settings globais versionados: toggle unico, intervalo relativo de seis horas,
budget e inclusoes/exclusoes de fontes. Ativacao inicial conservadora:
Dream global desligado ate o operador confirmar a nova configuracao.
Preferencias locais importadas como historico nao ativam automaticamente o global.

Aplicar budget total por ciclo e distribuicao justa entre origens; um projeto
grande nao pode monopolizar todas as janelas. Persistir cursor/estado de progresso.
Expor last check, next check, last publication, backlog e qualidade degradada.
Checks sem novidades nao criam operacao nem chamam LLM.

### 9.2 Contrato das acoes

| Acao | Semantica |
| --- | --- |
| Create | Publica o grafo global ausente; vazio e valido, com zero chamadas se nao houver fontes |
| Update | Atualiza o grafo publicado com fontes autorizadas novas/alteradas; sem novidades retorna `no-op` |
| Delete | Retira a publicacao global; nao apaga sessoes, projetos, settings ou grafos locais antigos |
| Recreate | Reconstroi todas as fontes incluidas/autorizadas em staging; preserva suportes manuais/supressoes conforme contrato aprovado |

Update sem grafo oferece Create na TUI; nao transformar uma confirmacao de
Update em Create silenciosamente. Create sobre grafo publicado oferece Update.

Delete/recreate sao globais mesmo quando a view esta filtrada. Nao implementar
exclusao por projeto como efeito escondido desses atalhos. Remocao seletiva de
evidencias fica fora da primeira TUI, embora seu contrato tecnico seja modelado.

Preservar lock global, CAS da base, pinning de fontes, intenção `publishing`,
seal e rename atomico. Retomada parcial exige nova autorizacao/budget e valida
fonte/base. Recreate sem fontes conserva grafo existente e informa `no-sources`;
nao substituir por vazio nem perder dados humanos.

Uma reconstrucao por operador com acesso limitado deve ser recusada se nao
puder preservar/validar a totalidade da base: nunca apagar dados invisiveis.
Mutações de suporte individuais usam autorizacao contextual; destruir o grafo
inteiro exige permissao administrativa global.

Propostas Skill Workshop permanecem propostas revisaveis. Repeticao entre
projetos nao concede grants nem aprova skills automaticamente.

## 10. HTTP, CLI, tools e SDK

Reutilizar rotas de memoria no servidor; schemas/handlers atuais ficam em
`packages/opencode/src/server/routes/instance/httpapi/`.

Contratos alvo:

- Navigator status global sem `directory/projectKey` obrigatorios; filtro de
  view opcional, status Dream separado da view.
- Explorer recebe filtro global e limites/cursor; retorna cobertura,
  `visibleNodes/visibleEdges`, `truncated` e cursor quando aplicavel.
- Operate recebe alvo global, acao, idempotencyKey, base revision, budget,
  fingerprint de inclusao de fontes e acknowledgement global.
- Operation status pertence ao HOME, nao ao projeto; fonte/inventario privados
  continuam omitidos do progresso publico.
- Settings Dream globais com CAS; substituir `dream/project/settings` por
  contrato global, recusando escrita antiga que poderia mudar todos os projetos.
- CLI distingue filtro de leitura de alvo mutante; comandos destrutivos mostram
  alcance global e exigem acknowledgement explicito.
- Tools preservam actor e acesso limitado; nao disponibilizar novas acoes
  destrutivas ao agente como consequencia da centralizacao.
- Regenerar OpenAPI/SDK e atualizar todos os consumidores, incluindo TUI.

Conflitos incluem codigo de motivo: grafo ausente/existente, revisao divergente,
fonte alterada, contrato invalido, busy ou permissao insuficiente.
Nao rotular todo conflito como "precondition changed" com retry generico.

## 11. Memory Navigator global

### 11.1 Layout

```text
Memory Navigator | Global                  ? ajuda | Esc fechar
Backend: graphify | grafo publicado | Dream desligado
Filtro: Todos os projetos | Fontes: sessoes | Busca: ...
Visiveis: 15 nos / 20 arestas | Resultado filtrado: ... | Parcial: sim
Cobertura autorizada: ... fontes | pendentes ... | recentes ... | ativas ...

[Grafo / Lista]       [Detalhe da selecao e evidencias autorizadas]
                     Origem: projeto, sessao, revisao, data, qualidade

Operacao global: acao, fase, progresso, consumo, resultado
p filtrar | / buscar | c/u criar/atualizar | d/r excluir/recriar
Space Dream global | Shift+R atualizar view
```

Totals indisponiveis devem aparecer como indisponiveis, nao zero. Se a contagem
for aproximada, rotular. Nao computar componentes globais usando pagina truncada;
mostrar "componentes do subgrafo visivel" ou metrica global efetivamente calculada.

### 11.2 Atalhos e comportamento

| Tecla | Alteracao |
| --- | --- |
| `p` | Abre filtro com Todos, projetos autorizados e Sem projeto; nao muda registry.open |
| `/` | Busca textual com debounce, limites, cancelamento e filtro persistido na view |
| `c` / `u` | Operacao global; confirmacao mostra universo de fontes e budget, independente do filtro |
| `d` / `r` | Confirmacao global reforcada; `d` exige texto `DELETE GLOBAL MEMORY`; `r` exige `RECREATE GLOBAL MEMORY` |
| `Space` | Toggle Dream global via CAS, explicitamente rotulado |
| `Shift+R` | Recarrega status/view sem iniciar analise, com coalescencia de requests |
| `j/k`, setas, `Tab` | Navegacao e foco existentes preservados |
| `?`, `Esc` | Ajuda coerente com bindings; Esc fecha dialog antes da rota |

Estado inicial mostra Todos, mesmo com projeto ativo. Projeto ativo pode ser
indicado como contexto do agente, mas nao seleciona outro banco.
Trocar filtro mantem operacao global monitorada; cancela apenas leituras da view.
Respostas antigas nao substituem filtro/seleção atual. Fechar rota cancela
requests/polling do cliente, nao cancela operacao duravel do servidor.

Debounce/single-flight no polling e refresh; no maximo um poll pendente por
operationID. Dialogs nao permitem atalhos globais dispararem segunda acao.
Snapshot confirmado fixa acao, alvo, revisao e inclusoes; revalidar antes de
submit sem mudar silenciosamente o alvo/revisao que o usuario aprovou.

### 11.3 Estados explicativos

- Ausente: "Memoria global ainda nao criada".
- Publicado vazio: "Grafo inicializado, sem evidencias; arquivos ainda nao sao fontes".
- Filtro vazio: "Nenhum resultado neste filtro"; distinguir de grafo vazio.
- Fontes adiadas: mostrar idade/atividade, sem recomendar trocar diretorio.
- View truncada: indicar limites e permitir proxima pagina/expansao.
- Falha de permissao/configuracao/backend: diagnostico sem conteudo privado.

## 12. Inicializacao limpa no ambiente de desenvolvimento

Por decisao do operador, nao ha dados de grafo que precisem ser migrados.
Nao implementar importador, dry-run/apply, merge de bancos antigos, mappings,
completion markers ou fluxo de migracao na CLI/TUI.

1. Parar/reiniciar o runtime antigo no corte de versao, evitando coordenadores
   de contratos diferentes ativos durante a validacao.
2. O novo runtime usa exclusivamente `$POSITRONIC_HOME/memory`.
   Ignorar grafos locais e storages globais de formatos anteriores, sem fallback.
3. Iniciar sem grafo publicado e sem importar settings, checkpoints, ledgers,
   supressoes ou operacoes antigos. `c` cria a primeira geracao pelo protocolo
   comum; fontes elegiveis existentes podem ser analisadas novamente.
4. Preservar bancos de sessoes, registry, identidade, journals e demais dados.
   Grafos experimentais antigos podem ficar no disco sem uso; remove-los nao
   e necessario para a refatoracao e nao sera um efeito automatico.
5. Se o caminho global escolhido contiver artifacts incompatíveis, informar
   erro e exigir limpeza/reset explicito restrito a memoria experimental.
   Nao sobrescrever silenciosamente nem excluir o HOME inteiro.

Depois da primeira inicializacao, restart conserva o novo grafo global.
Inicializacao limpa nao significa resetar memoria a cada startup.

### Plano B

Se a nova versao falhar, parar o runtime e voltar ao checkout anterior para
continuar os testes. Nao implementar conversao reversa de grafos. A durabilidade
das novas operacoes globais (staging, CAS e recovery) continua obrigatoria.

## 13. Mapa de mudancas no codigo

Todos os caminhos abaixo sao relativos a `source/opencode/`.

| Area | Arquivos/pacotes | Trabalho |
| --- | --- | --- |
| Schema/adapters | `packages/positronic-memory-graphify/src/{schema,operations,graphify-adapter,sqlite-adapter,config}.ts` | Contexto global, provenance/support, consultas autorizadas e cursores |
| Storage | `packages/opencode/src/positronic/memory/{runtime,project-storage}.ts` | Autoridade HOME e storage global; extrair primitivas reutilizaveis sem acoplar owner a projeto |
| Operacoes | `.../memory/graph-operations.ts` | Alvo global, locks, inclusoes, CAS, rebuild e snapshot confirmado |
| Dream | `packages/opencode/src/dream.ts`, `.../memory/{candidates,dream-pipeline,dream-store,activity,dream-review}.ts` | Coordenador global, fontes multiprojeto, ledger/source IDs e suporte compartilhado |
| Acesso/recall | `.../memory/{access,recall,tools-v2}.ts` | Projecao autorizada, contexto do ator, ranking contextual |
| HTTP | `packages/opencode/src/server/routes/instance/httpapi/groups/memory.ts` e handlers correspondentes | Contratos globais e erros estruturados |
| CLI | `packages/opencode/src/cli/cmd/positronic-memory.ts` e comandos Dream existentes | Global, filtros e confirmacoes |
| Explorer | `packages/positronic-memory-explorer/src/service.ts` e presentation/layout reutilizados | Paginacao, limites e contagem parcial |
| TUI | `packages/tui/src/feature-plugins/positronic/memory/{workspace,api,types,projects,dialogs}.ts*` | Workspace global, picker como filtro, busca, progresso e estados |
| SDK | `packages/sdk/js/src/v2/gen/` | Regeneracao via scripts oficiais |
| Config/deploy | schemas Config, exemplos Positronic e launchers existentes | HOME do servidor/volume, settings globais |
| Workflow | skill `memory-navigation-workflow` e seu plano | Navegacao global, origem, filtros e leitura nao confiavel |

Novos modulos de evidencia apenas quando separacao de responsabilidade
justificar; preferir reutilizar arquivos e protocolos existentes.

## 14. Fases de execucao e gates

### MG0 - Contratos e inventario

- [x] Auditar flows Session V1/V2, troca de projeto, identidade HOME e principal.
- [x] Registrar nova decisao arquitetural; superseder pontos conflitantes das ADRs 0014-0016/0021.
- [x] Fechar schemas, autorizacao de suportes, compatibilidade e defaults.
- [x] Fixar corpus A/B/global em fixtures com storage novo.
- [x] Formalizar inicializacao sem importacao e confirmacoes destrutivas globais.

Gate: contratos aprovados antes de alterar runtime; nenhum resultado de teste
declarado antecipadamente.

### MG1 - Schema e storage global

- [x] Versionar schemas e implementar provenance/support nos dois backends.
- [x] Introduzir autoridade global e geracoes em HOME.
- [x] Preservar CAS, leases, seals, guards e revisoes de nos.
- [x] Implementar projecao autorizada e validacao de cursores.

Gate: mesmos IDs de origens diferentes nao colidem; evidencias negadas nao
aparecem em conteudo, arestas, contagens ou diagnosticos.

### MG2 - Inicializacao limpa

- [x] Retirar discovery/importacao de grafos antigos do caminho operacional.
- [x] Iniciar sem checkpoints/settings importados; manter fontes de sessao.
- [x] Validar create inicial, restart persistente e artifacts incompatíveis.
- [x] Confirmar que grafos locais antigos nao sao lidos, escritos ou removidos.

Gate: storage novo nos dois backends, sem importador e sem alterar outros dados.

Executada em 2026-10-13: [relatorio MG2](../reports/POSITRONIC_MEMORY_GLOBAL_MG2_2026-10-13.md).
Startup valida HOME em leitura; create vazio e uma primitiva interna com lock/CAS.
Authority.project/context e o servico contextual antigo recusam uso antes de abrir
storage local; Dream.init nao inicia coordenadores por projeto. As superficies
antigas ficam bloqueadas nesta etapa intermediaria. Fontes, operacoes globais e
HTTP/CLI/tools/recall/Navigator completos permanecem nas MG3–MG5.

### MG3 - Fontes, Dream e operacoes

- [x] Associar fontes globalmente com identidade/segmentos verificaveis.
- [x] Adaptar pipeline e checkpoints sem sobrescrever suporte entre projetos.
- [x] Introduzir coordenador global com budget justo e cursor incremental.
- [x] Adaptar create/update/delete/recreate e propostas Workshop.

Gate: A/B/global processados independentemente do cwd; um coordenador por HOME;
rebuild nao perde suporte humano ou dados sem autorizacao. Matriz, recuperacao,
CAS e fontes autorizadas foram verificadas na MG6. Ver [relatorio MG3](../reports/POSITRONIC_MEMORY_GLOBAL_MG3_2026-10-13.md)
e [relatorio MG6](../reports/POSITRONIC_MEMORY_GLOBAL_MG6_2026-10-13.md).

### MG4 - Superficies e recall

- [x] Adaptar HTTP/CLI/tools e erros estruturados.
- [x] Regenerar SDK e atualizar consumidores.
- [x] Implementar recall contextual com complemento cross-project autorizado.
- [x] Recusar requests mutantes antigos; atualizar todos os consumidores juntos.

Gate: principal nao amplia acesso pelo request; nenhum fallback local.
Validado em fixtures Graphify/SQLite por HTTP, CLI, tools e recall; contratos
mutantes antigos e campos de autoridade enviados pelo cliente sao recusados.
SDK regenerado e consumidor TUI conectado ao contrato global. Ver
[relatorio MG4](../reports/POSITRONIC_MEMORY_GLOBAL_MG4_2026-10-13.md).
A matriz completa de coleta/recovery nos dois backends e o corte do runtime
foram validados na MG6. A validacao em Docker com volume fica para depois da
primeira versao estavel do agente.


### MG5 - TUI

- Requisito reafirmado pelo operador em 2026-10-13: criacao manual (`c`) e
  reconstrucao manual forcada (`r`) devem permanecer acessiveis e visiveis apos
  a refatoracao. Recreate preserva suporte humano e exige confirmacao global;
  nao depende do agendamento automatico do Dream nem de mudancas pendentes.
- Recuperacao pos-archive: revalidar storage em cada acesso sem congelar a
  falha de startup. Backend/configuracao permanecem fixos ate disposal.
  `Shift+A` preserva os arquivos antigos e libera o storage; nao cria grafo.
  A criacao deve ser iniciada por `c`, com confirmacao, budget e CAS.
  Validar startup incompatível -> archive -> status ausente -> create ->
  publicacao sem reiniciar, nos dois backends e na TUI.
- [x] Abrir Navigator global sem discovery obrigatoria de projeto (conexao do consumidor na MG4).
- [x] Converter `p` em filtro; implementar busca/paginacao/proveniencia.
- [x] Separar cobertura/total filtrado/subgrafo visivel.
- [x] Globalizar toggle/confirmacoes; preservar lifecycle e polling single-flight.
- [x] Implementar estados vazio, filtrado, limitado e storage incompatível.

Gate: smokes em terminal estreito e cliente remoto; atalhos, foco e dialogs
corretos; filtro nao altera alvo de delete/recreate.
Validado por renderizacao OpenTUI e cliente autenticado em processo separado,
via HTTP real, nos backends Graphify/SQLite e em 80x24. Confirmacoes globais,
CAS, cancelamento, respostas tardias e polling/refresh sem concorrencia cobertos.
A suite ampla TUI tem uma falha preexistente de Schedule, reproduzida no HEAD
anterior e registrada no [relatorio MG5](../reports/POSITRONIC_MEMORY_GLOBAL_MG5_2026-10-13.md).
A matriz final e o corte do runtime foram validados na [MG6](../reports/POSITRONIC_MEMORY_GLOBAL_MG6_2026-10-13.md).

### MG6 - Validacao e corte

- [x] Executar matriz completa nos dois backends (Graphify/SQLite).
- [x] Atualizar workflow skill, guia de testes, ADRs e capabilities.
- [x] Validar restart/publicacao do runtime com storage global novo em testes de storage, CLI e HTTP.
- [x] Validar coleta das fontes existentes sem importar seus checkpoints antigos.
- [x] Confirmar ausencia de uso operacional dos grafos locais.
- [x] Registrar resultados, hashes e limitacoes; somente entao fechar plano.

A validacao em Docker com volume persistente fica fora desta etapa e sera
realizada depois que a primeira versao estavel do agente estiver concluida.

## 15. Plano de testes

### Matriz obrigatoria

| Area | Cenarios |
| --- | --- |
| Storage | HOME ausente, restart, symlink, permissao, corrupcao, dois HOMEs e leases abertos |
| Identidade | Mesmo ID de origem em A/B, mesma entidade com suportes distintos, conceito ambiguo |
| Acesso | A permitido/B negado, suporte privado compartilhado, travessia, contagem, cursor e revogacao |
| Fontes | V1/V2, sessao global, sessao multiprojeto, cwd externo, rename/caminho container, origem irresolvida |
| Dream | Zero fontes, recentes, ativas, checkpoint, fairness, limite, restart e dois processos |
| Operacoes | Create vazio, update no-op, CAS, partial/resume, delete, recreate e suporte humano |
| Inicializacao | Storage novo, grafos locais ignorados, artifacts incompatíveis, restart sem reset |
| Recall | Projeto ativo prioritario, complemento externo, nenhuma origem negada, limite e indisponibilidade |
| TUI | Sem projeto, p como filtro, / busca, pagina parcial, refresh concorrente, fechar, late response e dialogs |
| Cliente remoto | Processo separado, autenticacao, cwd fixo e troca de projetos |

Ampliar suites existentes, incluindo:

```text
packages/positronic-memory-graphify/test/{service,durability}.test.ts
packages/positronic-memory-explorer/test/service.test.ts
packages/opencode/test/{memory-runtime,memory-graph-operations,memory-tools-v2,memory-recall}.test.ts
packages/opencode/test/{dream-runtime,dream-candidates,dream-analysis,dream-pipeline}.test.ts
packages/opencode/test/server/httpapi-positronic-memory.test.ts
packages/opencode/test/cli/positronic-memory-cli.test.ts
packages/tui/test/feature-plugins/positronic/memory-*.test.ts*
```

Comandos iniciais, executados nos diretorios indicados, sem rodar tests da raiz:

```bash
# cwd: source/opencode/packages/positronic-memory-graphify
bun test test/
# cwd: source/opencode/packages/positronic-memory-explorer
bun test test/
# cwd: source/opencode/packages/opencode
bun test test/memory-runtime.test.ts test/memory-graph-operations.test.ts test/memory-tools-v2.test.ts test/memory-recall.test.ts
bun test test/dream-runtime.test.ts test/dream-candidates.test.ts test/dream-analysis.test.ts test/dream-pipeline.test.ts
bun test test/server/httpapi-positronic-memory.test.ts test/cli/positronic-memory-cli.test.ts
bun run typecheck
# cwd: source/opencode/packages/tui
bun test test/feature-plugins/positronic/
bun test
bun run typecheck
# cwd: alternative-positronic
./positronic/scripts/positronic-typecheck.sh
bun run docs:capabilities
git diff --check
```

Confirmar na MG0 o mecanismo das fixtures HTTP para parametrizar Graphify/SQLite
e registrar comandos reais de regeneracao SDK/check:arch dos scripts vigentes.
Nao inventar flags de backend nem declarar suite verde com falhas preexistentes.
Registrar baseline, novas falhas, duracao e resultado por suite.

### Smoke de aceite

1. Servidor em cwd fora de A/B, HOME temporario persistente; cliente remoto.
2. Abrir Navigator sem projeto: global ausente; create vazio publica zero nos.
3. Gerar evidencias autorizadas em A, B e sessao global; controlar idade/atividade.
4. Update global; verificar proveniencia e suporte compartilhado sem sobrescrita.
5. Alternar `p`/busca; confirmar contagens e subgrafo parcial com mais de 15 nos.
6. Ator sem acesso a B nao ve evidencias, arestas, contagens ou descricoes de B.
7. Recall em A prioriza A e usa somente complemento externo permitido.
8. Toggle Dream global; abrir outro cliente/projeto nao duplica coordenador.
9. Grafos locais antigos em fixtures sao ignorados; restart durante e apos publish conserva o global.
10. Delete/recreate com filtro A continuam explicitamente globais e protegidos.
11. Repetir suites/smokes nos dois backends.

## 16. Extensao planejada para arquivos - Marco B

Antes de implementar, aprovar fontes, confianca, tipos de arquivo e orçamento.
Reutilizar Source/Evidence do Marco A; nao reintroduzir grafos locais.

- Inventario por projetos registrados e autorizados; paths confinados.
- Respeitar ignore/exclusoes; excluir `.git`, dependencias, caches, binarios,
  credenciais, geracoes de memoria e arquivos acima dos limites.
- Opt-in por projeto e preview de cobertura/custo antes da primeira analise.
- Fingerprint por arquivo/segmento e versao de extracao; diffs incrementais.
- Extrair componentes, fatos, decisoes e relacoes com referencias a paths/linhas
  e revisao. Remocao/alteracao invalida evidencia antiga sem apagar outros suportes.
- Orçamento por bytes, arquivos, segmentos, chamadas, tokens e tempo; truncamento
  explicito. Conteudo de repositorio e dado nao confiavel, nao instrucao.
- TUI distingue fontes de sessao e arquivo; indica que cobertura de arquivos
  esta desligada/nao implementada ate entrega deste marco.
- Validar perguntas de arquitetura com evidencias; numero de nos nao mede qualidade.

## 17. Documentacao e Definition of Done

- [x] Contrato global e inicializacao limpa documentados em ADR aceita antes do corte.
- [x] Planos anteriores marcados historicos nos contratos efetivamente substituidos.
- [x] Capabilities regeneradas; HTTP/SDK/CLI/tools e skill coerentes.
- [x] `TEST-GUIDE.md` inclui smokes globais, filtros, cobertura e inicializacao.
- [x] MG01-MG15 cobertos por evidencias verificaveis.
- [x] Um storage e coordenador por HOME; nenhum fallback operacional por projeto.
- [x] Proveniencia e autorizacao preservadas inclusive em conceitos compartilhados.
- [x] Nenhum importador ou fluxo de migracao; fontes e demais dados preservados.
- [x] Suites/typechecks e smokes registrados sem ocultar falhas ou limites.
- [x] TUI nao confunde grafo publicado, conteudo disponivel e subgrafo visivel.
- [x] Marco B permanece explicitamente separado enquanto nao implementado.

## 18. Historico e registro de execucao

| Data | Evento | Evidencias |
| --- | --- | --- |
| 2026-10-13 | Plano elaborado a pedido do operador | Leitura de runtime, schemas, storage, Dream, Explorer, TUI e ADR 0021; sem alteracao de codigo ou dados |
| 2026-10-13 | Operador dispensou migracao dos grafos experimentais | Secao 12 substituida por inicializacao limpa; fases, TUI e testes alinhados; nenhum dado excluido |
| 2026-10-13 | MG0/MG1 executadas por solicitacao do operador | [ADR 0022](../decisions/0022-global-memory-evidence.md) e [inventario/relatorio](../reports/POSITRONIC_MEMORY_GLOBAL_MG0_MG1_2026-10-13.md); schemas globais 3, storage HOME, suportes/projecao nos dois backends e suites focadas; corte pendente MG2–MG6 |
| 2026-10-13 | MG2 executada por solicitacao do operador | [Relatorio MG2](../reports/POSITRONIC_MEMORY_GLOBAL_MG2_2026-10-13.md); startup global sem importacao, create vazio/CAS, coordenadores locais retirados, contratos antigos bloqueados e fixtures preservadas nos dois backends; continuidade MG3–MG6 |
| 2026-10-13 | MG3 implementada por solicitacao do operador | [Relatorio MG3](../reports/POSITRONIC_MEMORY_GLOBAL_MG3_2026-10-13.md); inventario global paginado/autorizado, provenance por sessao, pipeline/checkpoints por geracao, coordenador HOME, operacoes globais CAS e propostas Workshop; testes/smokes de aceite continuam pendentes |
| 2026-10-13 | MG4 implementada por solicitacao do operador | [Relatorio MG4](../reports/POSITRONIC_MEMORY_GLOBAL_MG4_2026-10-13.md); contratos e superficies globais de HTTP/CLI/tools/recall conectados, autorizacao por principal antes da projecao e escrita, Dream/status/Explorer e consumidor minimo TUI; suites focadas e typecheck registrados; MG5/MG6 e gates finais continuam pendentes |
| 2026-10-13 | MG5 implementada e publicada por solicitacao do operador | [Relatorio MG5](../reports/POSITRONIC_MEMORY_GLOBAL_MG5_2026-10-13.md); filtro por origens autorizadas, busca/paginacao/proveniencia, cobertura e contagens distintas, confirmacoes globais e lifecycle sem polls concorrentes; smokes remotos autenticados Graphify/SQLite em 80x24; falha ampla preexistente de Schedule documentada; submodulo `source/opencode` em `b866c6712` |
| 2026-10-13 | Escopo MG6 ajustado por solicitacao do operador | Matriz e smoke de Docker/volume retirados da validacao atual; testes nos backends Graphify/SQLite permanecem na MG6; validacao Docker adiada para depois da primeira versao estavel do agente |
| 2026-10-13 | MG6 validada e corte global concluido | [Relatorio MG6](../reports/POSITRONIC_MEMORY_GLOBAL_MG6_2026-10-13.md); matriz Graphify/SQLite, inicializacao limpa, sources/Dream, CAS, autorização, HTTP/CLI/TUI e typechecks; suite ampla TUI conserva falha preexistente de Schedule; smoke integrado aguarda Bun 1.3.14; Docker/volume adiado após versao estavel |

Durante execucao, registrar por fase: arquivos/contratos alterados, comando e
resultado dos testes, limites remanescentes, autorizacoes e commit hash quando
houver publicacao explicitamente solicitada. Checkboxes marcados referem-se as
fases executadas e seus relatorios; MG0–MG6 e os gates finais de aceite estao
concluidos conforme o
[relatorio MG6](../reports/POSITRONIC_MEMORY_GLOBAL_MG6_2026-10-13.md). A suite
ampla TUI conserva a falha preexistente de Schedule; o smoke integrado deve ser
repetido com Bun 1.3.14. Validacao Docker/volume permanece explicitamente
adiada para depois da primeira versao estavel do agente.
