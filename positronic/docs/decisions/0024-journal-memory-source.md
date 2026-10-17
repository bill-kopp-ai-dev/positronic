# ADR 0024 — Journal como fonte de evidência na Memory global

- **Status:** Accepted para o contrato do adaptador; publicação e corte dependem do aceite G2.
- **Date:** 2026-10-14
- **Deciders:** operador + agente
- **Companions:** ADRs [0022](./0022-global-memory-evidence.md), [0023](./0023-journal-okf-foundation.md) e plano [Capability Journal](../plans/closed/POSITRONIC_CAPABILITY_JOURNAL_PLAN.md)

## Contexto

ADR 0022 reserva `Origin.file`; ADR 0023 define arquivos OKF, identidade
`(bundleId, noteId)`, estado ACL privado e `Memory pending`. J-7 precisa projetar
notas sem tornar o pacote Journal dependente do runtime do servidor e sem criar
uma segunda cópia autoritativa do conteúdo.

## Decisão

O pacote `@positronic/journal` expõe uma descrição neutra e bounded da fonte. O
servidor converte essa descrição nas estruturas versionadas de `MemoryEvidence`;
somente o servidor pode chamar esse adaptador, depois de revalidar a autoridade
Journal e a política da origem. Nenhuma rota, tool ou request recebe grants ou
`MemoryUpsertPayload` para essa projeção.

Origin `file` usa o `bundleId` persistido e `noteId` lógico; caminho, Concept ID
físico, processo e sessão que disparou a projeção não definem sua identidade.
`projectKey`, sessão/principal e resolução são preservados como proveniência e
restrições de acesso. A movimentação de arquivo ou projeto não autoriza criação
de uma nova nota nem une cópias de bundle: cópias exigem resolução explícita da
identidade e autorização.

Cada revisão canônica material gera evidência versionada própria. A nota é um
nó `observation`; título, tipo, resumo, tags e conteúdo bounded são metadata e
support da evidência. Nenhum conceito é unido por igualdade de título, texto ou
tag. Apenas links Markdown explícitos para `notes/<noteId>.md` geram candidatos a
edges, cada qual com seu support e após autorização dos dois extremos. Referências
quebradas e links externos não geram edges.

Somente fontes ativas, não arquivadas, não `deprecated` e sem revisão bloqueadora
são elegíveis para recall padrão. `cold` e fontes inelegíveis saem do contexto
imediatamente, mesmo se o grafo estiver pending. Archive/retract afeta somente
evidências e supports daquela origem; rebuild reconcilia fontes registradas e
preserva evidências independentes e supressões. Arquivos desconhecidos,
divergentes ou cópias não são importados por descoberta de diretório.

Outbox/recovery precisa tratar o arquivo OKF e seu estado operacional como fonte
canônica. A intenção é durável antes de publicar a projeção; replay é idempotente
e ordenado por revisão material e revisão de autorização. Uma revisão antiga,
ACL revogada ou nota arquivada não pode vencer evento posterior. Até a barreira
de leitura/rebuild e os dois backends passarem pelo aceite de J-7/J-5.5, o
contrato visível continua `Memory pending`; commit do Journal não afirma sync.

## Consequências

`JournalSource.describeSource` não importa `opencode` nem a implementação da
Memory. O adaptador servidor ainda deve integrar outbox/recovery, grants atuais,
projeções autorizadas, rebuild e ambos backends antes de marcar Memory sincronizada
ou liberar G2. Este parágrafo registra as condições da decisão inicial; o
estado de implementação está na ratificação J-17 abaixo. Esta ADR não autoriza
conversão de HOME nem ativação de produção.

## Ratificação J-17 (2026-10-15)

O bridge/outbox privado e a barreira de publicação foram implementados, com
verificações Graphify/SQLite registradas no plano. `synced` agora pode ser
confirmado por acknowledgement Memory e marcador durável; falha/ausência da
geração conserva `pending`. As exigências de ordenação, grants atuais e
retratação seletiva acima continuam normativas. O aceite completo G2 ainda
inclui as pendências de piloto convertido, integração e falhas registradas no
plano; implementação privada não equivale ao corte de produção.

A [ADR 0028](./0028-journal-operational-contract.md) consolida esse estado e
as decisões de manutenção/retenção sem mudar a identidade de `Origin.file`.

## Alternativas consideradas

- Usar `noteId` isolado como node ID: rejeitado porque ignora identidade do bundle,
  projeto e esquema versionado.
- Fazer upsert manual de Memory e depois append de Journal: rejeitado por criar
  duas escritas autoritativas sem atomicidade.
- Inferir edges por título ou tags: rejeitado porque não representa referência
  explícita e combina fatos sem evidência.

## Revisão da issue 0013 (2026-10-16)

A disponibilidade da projeção e a existência de uma intenção recuperável são
informações distintas. Os três estados públicos são preservados com diagnóstico
aditivo em `projectionStatus.memoryDiagnostic`: `queued`, `retrying`, `synced`,
`not-enqueued`, `failed`, `unavailable`, `ineligible` ou `stale`, indicação de retry
automático e, quando aplicável, tentativas/próximo retry. Não expor mensagens
arbitrárias de backend ou payloads da outbox.

A ausência da geração global passa a ser explicitamente `memory: unavailable`;
ela não apaga intenções recuperáveis nem confirma publicação. Ausência de intenção,
falha terminal e fonte inelegível não representam uma fila ativa. Esse diagnóstico
substitui a descrição anterior que conservava `pending` indistintamente na ausência
da geração. Leituras não criam Memory, não convertem documentos nem reenfileiram
entradas dead.

O claim imediato de uma mutação se restringe à sua intenção. Recuperação compartilhada
recompõe o agente e suas permissões atuais no Location da sessão, compara a revisão
de autorização persistida e revalida a fonte antes de publicar. Não usar a autoridade
da última mutação para processar fontes de outras sessões/projetos. Trabalho de
recuperação pertence ao escopo do servidor e não bloqueia a publicação do serviço.

`syncStatus` tem precedência de índice pendente; só é `synced` com índice current e
Memory confirmada. Páginas/índices agregam apenas os itens da página devolvida;
saúde agrega o conjunto autorizado e conserva cobertura parcial, ou unavailable
quando não consegue observar Memory. Diagnósticos agregados não expõem identidades.
O Navigator reconsulta projeções recuperáveis sem F5, reautoriza os reads e exige
releitura se documento ou revisão operacional mudaram.

Plano e verificações: [Journal Memory recovery](../plans/closed/POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md).
Esta revisão não libera gates de produção nem autoriza replay do HOME real.
