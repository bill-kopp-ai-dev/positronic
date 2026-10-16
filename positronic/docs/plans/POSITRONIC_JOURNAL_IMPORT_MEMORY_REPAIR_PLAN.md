# Journal global — plano de auditoria e projeção das notas importadas

- Data: 2026-10-16.
- Origem: [issue 0013](../issues/0013-journal-memory-projection-stays-pending.md).
- Estado: executado em 2026-10-16; 115 revisões projetadas e publicadas, duas supressões preservadas.
- Alvo: bundle Journal `global` e Memory global do HOME local.

## Resultado da auditoria inicial

O HOME local contém o bundle importado descrito no
[relatório de 15 de outubro](../reports/POSITRONIC_JOURNAL_GLOBAL_IMPORT_2026-10-15.md).
O manifesto confirma 117 entradas importadas. O relatório de integridade de
16 de outubro já conferiu os documentos e hashes sem alterar nenhuma nota.
Portanto, esta pendência é sobre projeção na Memory, não conversão do formato
canônico do Journal.

Consulta somente leitura ao estado atual encontrou:

- 117 registros no bundle; 115 notas ativas e candidatas pelos campos atuais,
  uma nota em lifecycle `cold` e uma nota arquivada;
- backend global Graphify com geração disponível;
- zero intenções na tabela `journal_outbox`;
- duas marcações de supressão, correspondentes à nota `cold` e à nota arquivada;
- as duas notas citadas na issue continuam ativas, estáveis e sem revisão
  pendente; não há intenção de outbox para suas revisões atuais.

“Candidata” descreve somente estado e elegibilidade estrutural. A autorização
efetiva ainda precisa ser revalidada por fonte no caminho de aplicação.

Isso explica como uma importação íntegra pode continuar sem projeção: o estado
atual não tem intents enfileiradas para as notas existentes. O defeito do claim
compartilhado foi corrigido no runtime, mas não cria trabalho para fontes sem
intenção registrada. Este plano não reproduz corpos; identificadores e
metadados das notas não devem ser copiados para relatórios versionados.

## Objetivo e limites

Projetar as notas ativas autorizadas na Memory global, preservando os documentos
canônicos, suas revisões e as supressões existentes. O conjunto candidato é de
no máximo 115 notas; cada fonte será revalidada no momento da execução.

Não converter nem reescrever as 117 notas, não reenfileirar a nota arquivada ou
a nota `cold`, não remover supressões e não alterar ACL ou proveniência histórica.
Não fazer replay de payloads antigos, editar SQLite diretamente, ou criar uma
segunda geração de Memory para contornar a autorização normal. Se a revalidação
recusar uma fonte, ela fica fora do lote e recebe um diagnóstico específico.

## Plano de execução

### P0 — Fixar o escopo e preservar o estado atual

- [x] Encontrar o bundle global e confirmar o total pelo manifesto e pelo banco.
- [x] Confirmar a disponibilidade da geração Graphify e consultar outbox e
      supressões em modo somente leitura.
- [x] Confirmar a elegibilidade das duas amostras relatadas sem ler seus corpos.
- [x] Antes de qualquer escrita, repetir as contagens e registrar o manifesto,
      geração/revisão Memory, revisões das notas, IDs de fonte e estados de
      supressão. O comando gravou snapshots privados com modo `0600` em
      `~/.positronic/journal-state/projection-repair-*.json`; a leitura foi feita
      pelo runtime, sem copiar SQLite vivo.

### P1 — Disponibilizar um caminho explícito e auditável

O runtime atual enfileira projeção após mutações de nota e recupera intents
duráveis. Foi acrescentado `positronic journal projection-repair`, comando
local exclusivo do operador, com simulação por padrão e aplicação explícita;
ele reutiliza JournalAccess, autorização, outbox e Memory. A operação não está
exposta a agentes, HTTP remoto ou chamadas de tools.

O comando deve aceitar somente o alvo `global`, limitar a concorrência, revalidar
cada fonte imediatamente antes do enqueue, usar o fingerprint de autorização
atual, respeitar as supressões e reclamar apenas a intenção criada para aquela
fonte. Repetir a execução deve ser idempotente. A simulação lista contagens e
diagnósticos sem imprimir corpos, payloads ou mensagens privadas do backend.

### P2 — Simular e revisar o lote

- [x] Produzir um inventário redigido com as 115 candidatas no máximo, revisão
  canônica, elegibilidade, estado de supressão e resultado esperado.
- [x] Excluir as duas fontes atualmente suprimidas; não restaurá-las implicitamente.
- [x] Confirmar que as candidatas ainda pertencem ao bundle global, estão ativas,
  autorizadas e têm revisão estável. A simulação aborta em caso de mudança do
  bundle/generation ou ausência da geração Memory. A divergência histórica do
  manifesto de importação é de uma fonte `cold` excluída do lote e foi registrada
  como exceção preexistente.
- [x] Fazer uma execução piloto em uma candidata ativa, verificar enqueue durável,
  `sent` e marcador `published`, e confirmar que a revisão canônica não mudou.

### P3 — Projetar as fontes aprovadas

O piloto confirmou `synced`; em seguida, o lote foi aplicado pelo comando local
em grupos sequenciais de cinco. Cada item passou pelo mesmo fluxo de descrição,
enqueue, autorização e publicação usado pelo produto. A operação pararia diante
de erro de autoridade, mudança de revisão, supressão ou falha. Nenhuma falha
transitória ou terminal ocorreu; nenhum replay de `dead` foi forçado.

Registrar apenas contagens agregadas e IDs técnicos necessários no artefato
local de auditoria, fora do repositório. Não registrar corpos, payloads,
credenciais ou mensagens arbitrárias de erro.

### P4 — Conferir e encerrar

- [x] Conferir que cada candidata aceita terminou em `sent` com `published = 1`
      e que a projeção da revisão atual informa `synced`.
- [x] Confirmar que as duas fontes suprimidas seguem suprimidas e que a nota
      arquivada e a nota `cold` continuam fora da Memory.
- [x] Comparar as 115 revisões projetadas antes/depois; todas permaneceram
      iguais. Os 117 documentos atuais também correspondem às 117 revisões do
      estado atual do Journal.
- [x] Conferir a geração Graphify e o estado por revisão/outbox das candidatas.
      Os nós, evidências e supports das duas amostras estão na geração atual;
      ambas preservam visibilidade `session`. A busca do operador não as mostra
      por esse filtro de acesso, portanto não foi usada como prova de publicação.
- [x] Atualizar a issue 0013 com contagens finais, exceções e evidência redigida.

### Resultado da execução — 2026-10-16

- Simulação: 115 notas ativas elegíveis; zero suprimidas entre as candidatas.
- Piloto: 1/1 `synced`.
- Lote: 115/115 `synced`; outbox em `sent` com `published = 1` para todas as
  115 revisões atuais. Duas fontes permanecem `suppressed`.
- Os nós, evidências e supports das duas amostras foram encontrados na geração
  Graphify ativa; seus registros mantêm escopo `session`. A busca autorizada do
  operador retorna zero para os títulos exatos, coerente com esse escopo e sem
  expor conteúdo.
- As 115 revisões capturadas antes e depois são idênticas. Integridade atual:
  117/117 documentos têm SHA-256 igual à revisão registrada no estado Journal.
- Exceção preexistente: o hash documental do manifesto de importação diverge do
  estado atual em uma entrada `cold`, fora das 115 candidatas. O arquivo atual
  corresponde ao estado atual, e a divergência já estava presente no snapshot
  anterior ao lote; a reprojeção não a alterou. Investigar a proveniência dessa
  revisão histórica separadamente, sem reativar nem projetar a fonte.
- Os snapshots locais contêm IDs/revisões técnicos, sem corpos, fora do Git e
  com permissões `0600`.

## Critérios de conclusão

- Cada nota ativa que passou pela revalidação tem uma intenção durável e
  publicação confirmada para a revisão canônica vigente.
- Fontes recusadas têm estado e motivo classificáveis; nenhum item é apresentado
  como sincronizado sem acknowledgement e marcador publicado.
- As duas supressões permanecem intactas; notas arquivadas ou `cold` não voltam
  ao grafo.
- Os 117 documentos atuais correspondem às revisões do estado Journal; as 115
  revisões projetadas não mudaram durante a operação. A única diferença contra o
  hash do manifesto original de importação é anterior ao lote e está registrada.
- O relatório final não contém conteúdo privado das notas.

## Riscos e controles

| Risco | Controle |
| --- | --- |
| Nota mudou entre simulação e aplicação | Revalidar revisão e autorização imediatamente antes do enqueue; abortar o item obsoleto |
| Reintrodução de conteúdo suprimido | Consultar estado de supressão no caminho de aplicação e excluir as duas fontes marcadas |
| Lote interrompido ou Graphify indisponível | Enqueue durável, claims por ID, retry limitado pelo worker e relatório por estado |
| Operação altera o Journal canônico | Usar somente descrição/enqueue/projeção; verificar as 117 revisões antes/depois |
| Exposição de conteúdo em logs ou Git | Saída redigida; artefato técnico local fora do repositório |
