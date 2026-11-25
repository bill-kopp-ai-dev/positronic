# ADR 0023 — Fundação privada do Journal OKF

- **Status:** Accepted para G0/E1 e J-1–J-6 privados, autorizado pelo operador em 2026-10-14. Corte de produção depende de G2.
- **Date:** 2026-10-14
- **Supersedes:** ADR 0008 parcialmente, quanto ao formato/API final e à escrita de conteúdo.
- **Companions:** ADRs 0005, 0011, 0022, 0024, 0026 e plano Journal.

## Decisão

Referência normativa fixada para estes ensaios: [OKF SPEC v0.2, commit `30d3228e1997f6626a5f160e74d1a8b346cd2d7b`](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/30d3228e1997f6626a5f160e74d1a8b346cd2d7b/okf/SPEC.md), consultado em 2026-10-14. Atualizar a referência exige rever as fixtures de conformidade.

Notas usam [OKF v0.2](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md), com frontmatter YAML seguro. A identidade lógica é `(bundleId, noteId)`; o Concept ID acompanha o caminho físico. Campos desconhecidos do documento são preservados. Requests têm schemas fechados. `generated` é preenchido pelo servidor; a API inicial não aceita `verified` nem fontes declaradas pelo cliente. A origem inicial é a sessão autenticada do escritor. Fontes adicionais e sínteses multifonte exigem um contrato posterior de concessões representáveis.

`journal-state/` é estado operacional privado, pertencente ao servidor, separado do bundle. Guarda identidade, ACL, revisão aceita, intenções e resultados de operações. O índice SQLite é descartável e usa tabelas próprias `journal_notes_v1` em `.positronic/state.sqlite`; o bundle global usa banco próprio no estado operacional. Reconstruir índice não concede acesso a arquivos desconhecidos. Divergências externas são recusadas, inclusive remoção de proteção no YAML.

A implementação E1 fica opt-in por `POSITRONIC_JOURNAL_OKF=1`. O código J-6 remove a API antiga; HOMEs existentes continuam na release anterior até G2. O novo caminho recusa legado não convertido. Não há migração automática. Não há escritor ou fallback legado na versão J-6. O adaptador HTTP preserva o composto antigo calculando summaries autorizados das notas novas.

## Autoridade e transporte

`JournalAccess` na camada servidor é a entrada operacional única de HTTP, CLI e tools. O pacote Journal implementa storage e contratos neutros, sem importar o runtime. HTTP autenticado representa o operador dono deste HOME, como as superfícies operacionais existentes; bearer não representa uma sessão de agente nem uma delegação. Isso não cria identidades remotas por token. Escrita de conteúdo pelo operador é negada antes da resolução do alvo. Tools derivam sessão e regras do contexto server-owned; a autoridade valida a existência da sessão. Runtime sem delegação específica é negado.

As permissões iniciais são `journal_read`, `journal_provenance`, `journal_append`, `journal_update` e `journal_archive`. Policy deny prevalece sobre defaults. `ask` exige reconhecimento pelo canal que o pode obter. Operador lê notas mediante policy de conteúdo/proveniência e acesso ao projeto; agente lê somente a própria classe de sessão neste estágio. Não há compartilhamento implícito entre sessões. Grants são recalculados em cada chamada, inclusive cursor, idempotência e consulta de operação. Operações são visíveis apenas ao principal emissor atualmente autorizado.

CLI humana usa HTTP com autenticação e não aceita `invoker`. Append/update são executados por tools de sessão; a CLI recusa escrita humana com orientação para `/journal-add`. A consulta de operações usa o mesmo envelope de resultado em HTTP/tools/CLI.

## Limites e durabilidade iniciais (J-P1/J-P2)

- Documento completo UTF-8: 8 KiB; página: até 100 summaries; índice HTTP/composto legado: 256 KiB; até 512 notas por bundle.
- Quota gerenciada: 16 MiB por bundle incluindo seu estado; 64 MiB para journals, journal-state e journal-backups. Memory não participa deste hard limit; a coordenação conjunta fica em J-16. Reserva mínima de recovery/disco: 64 KiB. Admissão inclui estado novo e temporários. Saturação bloqueia crescimento.
- Identificadores de request são handles HMAC emitidos pelo servidor, vinculados a alvo/principal, com validade de 30 dias. Expirados retornam conflito mesmo após coleta do resultado. No máximo 4096 operações por bundle; saturação bloqueia novas admissões. Somente resultados terminais expirados podem ser coletados; nenhuma intenção incerta é descartada.
- Lock entre processos reutiliza `FileLock` do core: recuperação somente de PID comprovadamente morto no mesmo host. Nenhum timeout transfere propriedade de um writer vivo. Operações são serializadas no HOME, coordenando quota e reservas de requestId.
- Intenção durável precede publicação por temporário privado, fsync, rename e fsync do diretório. Após crash, revisão publicada que coincide com intenção é reconhecida; intenção sem publicação é encerrada sem commit, sem publicar conteúdo sob grants antigos. Divergência é conflito. Falha de índice depois da publicação retorna `committed: true` e projeções pendentes.
- Cada resultado separa commit local de projeção Memory. Até a integração/replay e a barreira de leitura de J-7 serem aceitos em G2, Memory fica explicitamente `pending`; não há falsa afirmação de sincronização.

O footprint total do SQLite compartilhado de projeto e o storage Memory ficam fora da cobertura inicial do hard limit dos diretórios HOME acima. A admissão reserva conservadoramente espaço para reconstrução da projeção local, incluindo rollback/temporários e tamanho máximo das notas; não declara quota conjunta já aplicada a outros writers. A cobertura ampliada fica em J-16.

Grants e revisão aceita são conferidos novamente sob lock, imediatamente antes de publicar. A decisão de autorização tem esse ponto de linearização; uma revogação posterior não desfaz um arquivo já publicado. Edição concorrente fora da aplicação é rechecagem de divergência, nunca uma intenção autorizada de atualização.

Archive conserva documentos e identidade. Não há purge, limpeza de backups nem automação autorizada por esta decisão. J-6 remove os cinco métodos legados no código e migra contexto/CLI/tools/Projects. O corte de produção e a integração Memory ainda exigem os demais itens de G2.

## Consequências

A reserva de cada intenção é persistida e contabilizada nas admissões de todos os bundles sob o lock por HOME; commit com índice pendente conserva sua reserva até recovery/reindexação. Cancelamento do transporte aguarda a Promise do storage terminar antes de liberar o lock. Assim, outra operação não usa a capacidade reservada nem publica em concorrência com uma escrita ainda em andamento.

E1 entrega uma fundação privada verificável. A serialização por HOME e os limites de corpus priorizam recuperação e isolamento; não constituem desenho de escala ilimitada. G0 registra baseline antes das mudanças; G1 exige testes de crash, lock, ACL, CAS e contrato. Nenhum estado do HOME real é convertido durante a execução.

## Implementação J-6 e fronteira de release

O bundle contém somente conceitos OKF, índice raiz derivado e arquivos de
arquivo. `journal-state` mantém schema v1, separado de OKF v0.2; a projeção SQLite
v2 usa ledger próprio `journal_index_schema`, adicionando documento completo e
Concept ID atual em `journal_notes_v1`. Não modifica user_version, outras tabelas
nem descarta as tabelas journal legadas. A reconstrução usa somente revisões
aceitas; arquivos desconhecidos/alterados não ganham grants por inspeção.
Serialização YAML é determinística e rejeita aliases/tags/duplicatas, excesso
de complexidade, UTF-8 inválido e surrogates isolados. Campos/tipos desconhecidos
e as duas formas de verified sobrevivem ao round-trip.

Paths distinguem bundle, nota, arquivo, índice Markdown e SQLite. O helper antigo
journalPathForProject continua apenas localizador do arquivo legado para
inventário; ProjectLayout passa a expor journalBundlePath. Documentos/temporários
novos usam 0600 e diretórios novos 0700. Backup bruto permanece fora do bundle.
Inspeção recursiva é read-only e não faz migração/reconhecimento autorizado.
Links quebrados são diagnósticos; index raiz pode declarar okf_version 0.2.

Global Agent recebe provider neutro do host, vinculado ao ator e às regras da
sessão em cada turno V1/V2; HTTP usa o operador autenticado. List/read reautorizam,
retiram cold/archive/deprecated do contexto e respeitam 8 KiB de UTF-8 após escape
XML. Sem provider não há leitura de journal. O pacote global-agent não importa
JournalAccess nem runtime. Projects não lê mais NDJSON obsoleto nem expõe uma
contagem sem grants: entryCount passa a ser opcional; preview usa o adapter.

A implementação não troca arquivos do HOME real nem ativa OKF por default.
Não executar esta release sobre um HOME legado como se a conversão já tivesse
ocorrido: suspender writers e usar J-8/G2 antes da atualização coordenada. A
release anterior continua sendo o leitor para inventário/conversão. Rollback
precisa preservar também notas novas, estado e outbox, conforme o plano.

## Extensões de manutenção J-14

O OKF aceita opcionalmente proteção, lifecycle, `cooled_at`, `occurred_at` e
reviews validadas. Parse e leitura permanecem puros: defaults não são gravados,
e `cold` sem data requer diagnóstico e reparo explícito com timestamp fornecido.
Reviews têm identidade estável por nota/kind/fonte/versão da regra; contradição,
staleness, duplicação, falta de suporte e supersedência bloqueiam recall padrão.
`protected_writer_only` é inválido como frontmatter: direitos continuam sendo
projeção server-owned.

O state operacional mantém schema v1 e adiciona blocos opcionais para contadores
limitados de uso/reforço, importância, versão da política e histórico de
transições. Esses campos não alteram revisão documental nem são materializados
por leitura. O log é bounded e pode compactar histórico em sumários por nota e
tipo; ao atingir limites sem compactação possível, a operação falha com
diagnóstico. J-14 não habilita endpoints nem writers de manutenção; autorização,
transações e persistência durante mutações pertencem a J-15. Os valores iniciais
de importance/decay permanecem sujeitos à calibração de J-P5.

## Extensões de transação J-15 — registro da entrega inicial

As primeiras mutações autorizadas usam handles requestId, CAS da revisão OKF,
revalidação sob lock e intenção persistida antes da publicação. Protection,
lifecycle e reviews alteram o documento por publicação atômica e registram
eventos server-owned; reinforcement atualiza somente o estado operacional e
registra fonte/evidência bounded sem mudar a revisão material ou `importance`.
Archive e restore usam rename, identidade lógica estável, colisão recusada e
recovery por revisão/caminho. A projeção Memory continua separada e pendente até
replay confirmado.

As grants adicionais são `journal_protect`, `journal_lifecycle`,
`journal_review`, `journal_reinforce` e `journal_restore`, além de
`journal_read`/`journal_provenance` exigidos para localizar e validar o
documento. Protection e restore são operator-only; lifecycle é operator/agent;
review permite sinalização autorizada, mas resolução é operator-only;
reinforcement é agent-only. O handler HTTP autenticado continua representando
operator. Ferramentas agent-only não aceitam invoker, projeto ou autorização
declarados como confiáveis pelo payload.

O endpoint de aging é diagnóstico baseado em `cold` e `deprecated`, sem
pontuação de descarte nem mutação. Estatísticas expõem somente notas autorizadas.
J-P5 continua bloqueando cálculo/decay de importance e J-P2 bloqueia execução de
purge. Compactação multi-nota, `repoMaintenance` físico, inspeção de operação
composta e reconciliação durável archive/Memory seguem fora do contrato entregue
até delegação, outbox e políticas serem completadas. Esta extensão não aprova
retenção física nem muda o opt-in `POSITRONIC_JOURNAL_OKF=1`.

## Ratificação J-17 (2026-10-15)

A limitação `Memory pending` da fundação acima é histórica: o bridge privado
agora pode confirmar `synced` após acknowledgement/marcador durável, mantendo
commit canônico separado de projeções. O aceite completo G2 permanece pendente.
J-15 também implementou compactação agêntica reversível, inspeção/rebuild
explícito do índice e recuperação archive/restore via outbox, com pendências
semânticas/adversariais descritas no plano. Não há manutenção física destrutiva.

J-16 implementou admissão coordenada para Journal/outbox/backups e inventário
parcial; Memory e SQLite compartilhado continuam observados sem quota conjunta.
As ADRs 0026/0027 preservam ausência de purge e defaults opt-in. A
[ADR 0028](./0028-journal-operational-contract.md) e o
[contrato operacional](../../../docs/guides/JOURNAL_MAINTENANCE.md) consolidam autoridade,
pause/revogação, estados, saturação protegida e limites de recuperação.

## Ativação local autorizada do global vazio (2026-10-15)

O operador autorizou explicitamente ativar OKF no journal global vazio de
`/home/bill/.positronic`, preservando os quatro journals legados de projetos
sem conversão. O comando instalado em `/home/bill/.local/bin/positronic`
exporta `POSITRONIC_JOURNAL_OKF=1` para esse HOME quando a variável não tem
valor explícito; `POSITRONIC_JOURNAL_OKF=0` continua desativando o recurso.
Outros HOMEs conservam sua configuração explícita.

O lançador versionado inicializa a política global ausente com o template
permissivo previsto na ADR 0006. O opt-in local não altera o default do código
compartilhado. O store continua recusando `JOURNAL.md` legado com
`legacy-conversion-required`. Esta autorização não inclui conversão, replay
ou liberação do gate G2 dos quatro journals existentes.

## Autorização de consolidação local das 117 entradas (2026-10-15)

Após o inventário dos quatro journals, o operador autorizou explicitamente
converter suas 117 entradas para o bundle `global` deste HOME de testes.
Esta autorização posterior inclui a remoção dos quatro `JOURNAL.md` antigos
e da cópia histórica de reparo após conferência integral da importação, sem
retenção de backups. É uma exceção local à retenção prevista para o piloto;
não altera a política de retenção do produto nem autoriza purge de notas OKF.

A consolidação preserva separadamente cada posição de entrada, inclusive
conteúdo repetido, autor, timestamp, referências e identificação/caminho do
projeto de origem. A conversão é preparada fora do HOME real e publicada sob
o lock compartilhado do Journal, com writers pausados. O manifesto privado
de correspondência guarda hashes e proveniência em
`journal-state/global/import-manifest.json`; não contém cópias dos corpos.
As revisões aceitas são registradas explicitamente e o índice é reconstruído
pelo store. Acesso inicial é do operador local sujeito à política vigente;
sessões históricas sem identidade autenticada não recebem grants inventados.

O aceite desta operação local não declara o gate G2 inteiro concluído nem
confirma sincronização com Memory; essa projeção permanece explicitamente
pendente até replay autorizado e confirmado.
