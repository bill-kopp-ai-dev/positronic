# ADR 0032 — Contexto e serviços por localização

- **Status:** Accepted
- **Date:** 2026-10-19
- **Phase:** F3.8 / RP0–RP4
- **Deciders:** operador (plano F3.8) + agente (auditoria e execução)
- **Companions:** ADR 0001 e auditoria F3.8

## Context

Context Sources próprios e resolução de serviços por localização precisam participar do runtime V2.

## Decision

Preservar extensões de SystemContext, LocationServiceMap e produtores próprios. A fachada fixa os exports consumidos.

O diff mínimo e a distinção entre adições próprias e alterações upstream
ficam no [catálogo versionado](../../upstream/patches.json), família `context-extension`.
O inventário [audit.json](../../upstream/audit.json) preserva a revisão original;
o catálogo de patches é regenerado da base por SHA e verificado por replay.

## Regression

- `packages/core/test/location-map-extension.test.ts`
- `packages/core/test/system-context/registry.test.ts`
- `packages/core/test/event-paging.test.ts`
- `packages/opencode/test/system-context/positronic.test.ts`

A verificação de integridade/replay cobre cada arquivo da família, incluindo
assets e suporte. Testes comportamentais exercitam o contrato em execução;
retirar o diff ou as adições próprias invalida o catálogo e/ou esses contratos.
Aceites e resultados são registrados no relatório F3.8, sem presumir sucesso.

## Elimination path

Adotar os hooks públicos equivalentes quando cobrirem registro e composição por localização.

## Consequences and alternatives

Na revisão de uma release do Positronic, reavaliar os patches da família,
especialmente os mantidos por mais de seis meses. A alternativa de reescrever
o runtime é fora do escopo. A fachada não torna internals upstream estáveis;
mudanças de contrato exigem revalidação. Não muda autoridade de serve,
storage, política, defaults opt-in ou migração de HOME.

## References

- [Plano F3.8](../plans/closed/POSITRONIC_F3_EXECUTION_PLAN.md#f38--reestruturação-para-independência-fork-patched)
- [Auditoria](../plans/closed/POSITRONIC_F3_FORK_PATCHED_AUDIT_PLAN.md)

## Adendo — A-007 / E1 (2026-11-04)

O [contrato Stage-2 §29](../plans/closed/2026-10-27-stage-2-remediation-plan.md#29-a-007-e1--contrato-e-composição-da-integração-v2-2026-11-04)
define uma extensão Location-scoped de inscrição de tools com implementação
vazia no Core. Ela recebe a capacidade de inscrição do registro e instala um
refresh de catálogo, sem callback de execução ou autorização no registro.
A aplicação fornece os serviços MCP existentes por identidade; o grafo da
Location não constrói outro gestor. Inscrições MCP usam exclusividade com
escopo; inscrições ordinárias preservam a precedência vigente. O desenho
mantém `Tool.make`, o registro Location-scoped e a identidade Effect única.
Implementação e regressões permanecem para E2/E3.


## Adendo — A-007 / E2 (2026-11-04)

Implementação entregue conforme E1: extensão canônica Location-scoped,
composição com o gestor compartilhado da aplicação, chamada protegida e
preservação de erros no histórico durável. A evidência focal usa MCP stdio real
e provedor simulado; a matriz E3 e a prova com LLM real E4 permanecem pendentes.
Contrato aplicado, arquivos e limites no [Stage-2 §30](../plans/closed/2026-10-27-stage-2-remediation-plan.md#30-a-007-e2--descoberta-e-execução-mcp-no-v2-2026-11-04).

## Adendo — poda da Home Positronic

Na Location cuja raiz coincide com a Home Positronic configurada, a busca
automática usa ripgrep e exclui na origem as árvores internas `runtime` e
`logs`. O watcher Parcel aplica os mesmos caminhos absolutos nas assinaturas
habilitadas. A escolha evita o índice e watcher próprios do FFF nessa Location;
projetos mantêm o backend e os nomes de diretório usuais. Caminhos internos
explicitamente solicitados continuam acessíveis sob a política existente.
Detalhes e resultados estão no [plano de memória](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md).

## Adendo — retenção de índices e watchers por Location

O mapa de Location mantém o TTL de 60 minutos para o grafo geral. Cada
composição compartilha um cache separado, com até 16 recursos pesados
ociosos (índices e watchers juntos) por até dois minutos depois da última
referência. A capacidade descarta o ocioso mais antigo; recursos ativos
não contam para esse limite. Busca, inicialização e assinatura mantêm a
referência no escopo que as consome. Reaquisição e fechamento são
serializados: uma referência não recebe uma instância em finalização.

O compartilhamento exige o mesmo mapa, diretório e workspace, na mesma
geração de configuração e política. Descarte ocioso não recarrega a
configuração do grafo. Invalidação explícita retira a geração antiga do
roteamento, preserva suas referências ativas e inicia uma geração nova
somente se for solicitada. A autoridade de execução de sessões não muda.
Evidência e limites na [Fase 13 do plano de memória](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md#fase-13--encerrar-recursos-pesados-de-locations-ociosas).

## Adendo — remoção de assinantes durante despacho (2026-11-21)

O despacho de `EventV2` percorre uma cópia da lista de listeners para que
uma remoção durante a publicação não pule o assinante seguinte. O teste
`packages/core/test/event.test.ts` cobre a remoção pelo próprio listener.
Os limites do SSE por Location estão na
[fase 12 do plano de memória](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md#fase-12--colocar-limite-nas-filas-de-clientes-lentos).

## Adendo — aquisição sob demanda na Location (2026-11-20)

A montagem de uma Location não cria mais o índice de arquivos. No backend
ripgrep, a enumeração recursiva da Location só é disparada pela primeira
busca que precisa do seletor de arquivos; no backend FFF, o índice só é criado
na primeira operação de busca, e a varredura inicial do FFF é aguardada com
tempo limitado. A aquisição é única por escopo: requisições concorrentes
compartilham a mesma aquisição, e uma aquisição falha não é retida — a
próxima chamada repete o trabalho em vez de reproduzir uma rejeição eterna.
O recurso adquirido é finalizado pelo escopo que possui a Location: o índice
FFF é destruído no fechamento do escopo e a enumeração ripgrep é interrompida
com ele.

A descoberta do repositório de snapshot também saiu da montagem: ela ocorre na
primeira operação de snapshot. A captura continua ocorrendo no início do turno
e antes da ação mutante, como antes.

O watcher Parcel e o registro de tools foram avaliados e permanecem como
estavam: o watcher de `.git` alimenta o contrato ativo de atualização de
branch, e o registro de tools já é materializado sob demanda.

Detalhes e resultados estão no [plano de memória](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md).

## Adendo — leitura paginada do fluxo durável de eventos (2026-11-21)

O serviço de eventos deixa de materializar o histórico inteiro de um agregado
em uma única leitura. A leitura interna passa a ser paginada: sequência
exclusiva, `ORDER BY seq`, teto de linhas e orçamento de bytes em trânsito. O
orçamento é aplicado antes de materializar qualquer payload, porque a
varredura de candidatos projeta apenas a sequência e o tamanho do payload. Um
evento maior que o orçamento é processado isoladamente, sem ser omitido, e a
exceção é registrada.

O consumo passa a ser puxado: o próximo lote só é lido quando o consumidor o
demanda, o cursor avança com o evento entregue ao consumidor e o sinal de
eventos novos permanece registrado antes da primeira leitura, sendo usado
apenas como notificação para continuar até esgotar a consulta. A leitura não
segura transação nem conexão aberta enquanto o cliente remoto está parado
entre lotes. Nenhum índice novo é criado e o esquema do banco não muda.

A regressão está em `packages/core/test/event-paging.test.ts`; a medição e os
limites estão no [plano de memória](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md).

## Adendo — orçamento de bytes na saída de tools (2026-11-21)

A saída de uma tool deixa de ser materializada antes do limite. O
`ToolOutputStore` passou a ter orçamento em bytes para texto, para o campo
`structured` e para anexos, e a escrita no armazenamento gerenciado é
incremental: o produtor grava no arquivo gerenciado conforme os bytes chegam e
mantém em memória apenas a prévia limitada (cabeça e cauda). A escrita
progride sob contrapressão — cada trecho só é confirmado quando está
persistido — e o arquivo parcial é removido quando o produtor falha ou o
trabalho é cancelado.

O campo `structured`, que antes atravessava o limite de texto sem ser
limitado, passa a ser medido: quando excede o orçamento, o valor integral vai
para o armazenamento gerenciado e a projeção recebe uma referência explícita
(`truncated`, `bytes`, `reference` e prévia). O mesmo vale para anexos acima
do orçamento, que são gravados no armazenamento gerenciado e referenciados
por texto em vez de transported como payload base64. A falha da escrita
gerenciada é explícita: a tool falha com o motivo da falha de armazenamento,
sem truncar em silêncio.

A referência é um caminho sob o diretório gerenciado, com a retenção existente
de 7 dias e as permissões existentes do armazenamento. Depois do prazo, a
limpeza remove o arquivo e a ausência do arquivo é a representação explícita
de indisponibilidade: a projeção e o prompt nunca guardam a íntegra, e nada
expande a íntegra de volta no prompt.

O shell deixou de capturar a saída em memória: `AppProcess` passou a
oferecer `runToSink`, que consome a saída combinada do processo como fluxo de
bytes e aplica o orçamento do armazenamento gerenciado como limite de captura.
O produtor que entrega payload já materializado continua sendo limitado na
fronteira suportada — a validação ocorre antes de criar cópias novas, e o
pico ocorrido dentro de um produtor que não aceita leitura incremental não é
limitado por esta fase.

Detalhes e resultados estão no [plano de memória](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md).

## Adendo — orçamento de bytes na assinatura de eventos (2026-11-21)

`EventV2.allBounded` deixou de receber um número de eventos e passou a
receber limites declarados: `maxEvents` e `maxBytes`. O tamanho de um evento
é medido no payload serializado, em UTF-8, uma vez por evento e
compartilhado entre os assinantes. O assinante retém, no máximo, o
orçamento configurado: o evento em consumo permanece contado até o
próximo, de modo que um assinante que para de ler não acumule mais do que
o teto.

O estouro do orçamento de bytes encerra o stream com
`SubscriberOverflowError`, que agora carrega `maxBytes` e `pendingBytes`.
O contrato de recuperação não muda: o consumidor reconcilia a visão a
partir do estado durável. Um evento que, sozinho, excede o orçamento não é
entregue e isola apenas o assinante que o excedeu.

A regressão está em `packages/core/test/event.test.ts`; as medições e os
limites estão no
[plano de memória](../plans/closed/08-POSITRONIC_NATIVE_MEMORY_REFACTOR_PLAN.md).
