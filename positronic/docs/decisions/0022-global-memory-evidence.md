# ADR 0022 — Memória global com evidências e suportes autorizados

> **Direção atual, 2026-11-17.** A [ADR 0057](./0057-native-agent-runtime.md) define a execução nativa do agente como alvo. A validação em volume Docker mencionada abaixo é histórica para a implantação OCI do agente.

- **Status:** Accepted; corte MG6 validado em 2026-10-13
- **Date:** 2026-10-13
- **Deciders:** operador + agente
- **Supersedes parcialmente:** ADRs 0014, 0015, 0016 e 0021 quanto a particionamento, autoridade, proveniencia e defaults
- **Plano:** [Memory global](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_GLOBAL_REFACTOR_PLAN.md)

A memória do agente tem um único contexto lógico global e gerações em
`$POSITRONIC_HOME/memory`. HOME deriva de Paths no servidor; directory, registry
aberto e filtros não determinam storage. Graphify permanece default e SQLite
uma escolha explícita, sem failover. Novas gerações usam schema 3; manifest,
settings e coordinator usam schema 2 com alvo global e backend explícito.
Formatos experimentais anteriores bloqueiam uso do mesmo caminho, sem conversão,
importação, sobrescrita ou exclusão. Reads ausentes não criam diretórios.

No grafo, um nó estrutural possui ID, domínio, kind e revisão interna. Conteúdo,
rótulo e metadata pertencem aos suportes. Cada suporte referencia uma evidência
versionada, que referencia Origin (session/manual/file, este sob ADR 0024), fingerprint,
revisão de origem, extractorVersion, validade e observadoEm. Transcript integral
não faz parte do schema. Um nó pode ter vários suportes independentes. Atualizar
ou retratar evidência substitui apenas seus próprios suportes. Suporte manual
continua independente do Dream; rebuild deverá preservá-lo na MG3.

IDs derivam de tuplas versionadas e SHA256: observações incluem Origin completo
e domínio; entidades incluem domínio/kind/chave semântica qualificada. Nome
lexical sozinho não constitui chave semântica. Origem irresolvida permanece
`unresolved` e exige principal explícito; não herda permissão global.

Os grants são produzidos exclusivamente pelo servidor/MemoryAccess e Policy.
Read, write, traverse e provenance possuem conjuntos separados de projetos,
sessões e acesso global. Cada suporte exige permissão de sua origem e suas
restrições session/principal. ViewFilter nunca adiciona grants. A projeção remove
suportes negados antes de busca, contagem, página, cursor, conteúdo e travessia.
Arestas exigem suporte próprio e ambos os extremos autorizados. Conteúdo compartilhado
só é construído a partir de suportes permitidos; sem suporte visível o nó não
existe para o leitor. Proveniência pode ser negada mesmo quando conteúdo é permitido.
Erros não carregam IDs/conteúdo privado.

Cursores opacos vinculam geração, projeção autorizada, principal/grants e filtro;
revogação invalida continuidade. Revisões públicas de nós derivam apenas da
projeção autorizada e da geração; revisões internas permanecem privadas. CAS de
evidência e CAS do manifest ocorrem dentro do lock/transação. Leases por request,
seal, intenção durável de publicação e retenção das gerações antigas continuam
obrigatórios. O protocolo de operações e recovery será conectado na MG3.

Dream global com settings CAS inicia desligado, com intervalo de seis horas,
seleção explícita de fontes e budgets limitados a dez lotes, 200 análises e
30 minutos por autorização (12.000 caracteres de input/1.024 tokens de output
por análise por default);
recall continua opt-in. Coordenação por HOME e fontes multiprojeto serão
conectadas na MG3. Delete/recreate exigem permissão administrativa global,
grant `administrative` produzido pelo servidor e Policy `memory_delete` para
alvo global, acknowledgement `DELETE GLOBAL MEMORY` / `RECREATE GLOBAL MEMORY`, revisão e
inclusões fixadas; filtro visual não altera alvo. Contratos mutantes antigos
serão recusados na MG4, sem reinterpretação global.

MG0/MG1 introduzem contratos e primitivas globais. MG2 valida o HOME capturado
no startup, conserva ausência em leitura e oferece create vazio interno com
lock/CAS. Retira a autoridade de storage por projeto e seus coordenadores Dream;
requests contextuais antigos são recusados antes de abrir grafos locais. Não
reinterpretar esses requests como mutações globais. Settings/checkpoints locais
não são descobertos; fontes de sessão continuam preservadas. Artifacts globais
incompatíveis bloqueiam inicialização e escrita, sem reparo/reset automático.

Recuperação administrativa não congela a falha de startup: cada acesso global
revalida o storage, mantendo HOME/backend/configuração capturados até disposal.
Archive explícito preserva os arquivos legados fora da raiz; não inicia create
nem chama LLM. A TUI deve tornar visíveis `c` (criação manual) e `r`
(reconstrução manual forçada), com budget, CAS e confirmação. Recreate preserva
suportes manuais e mantém o grafo anterior legível até a nova publicação; não
depende do agendamento automático nem da existência de mudanças pendentes.

O corte global foi concluído na MG6. HTTP, CLI, tools, recall, Dream e Navigator
usam o contrato global; fixtures confirmam que grafos e checkpoints locais
antigos não são descobertos, importados nem alterados. A matriz Graphify/SQLite,
o smoke remoto local autenticado, os typechecks e seus limites estão registrados
no [relatório MG6](../reports/POSITRONIC_MEMORY_GLOBAL_MG6_2026-10-13.md).
Historicamente, a validação do agente em Docker com volume persistente foi adiada para depois da
primeira versão estável do agente.

## Revisão Journal — J-17 (2026-10-15)

A [ADR 0023](./0023-journal-okf-foundation.md) introduz arquivos Journal OKF e
estado operacional separado. A [ADR 0024](./0024-journal-memory-source.md)
define a identidade/revisão de `Origin.file`, restrições de grants, retratação
seletiva e preservação em rebuild. Bridge/outbox e barreira de leitura estão
implementados no ambiente privado, com verificações Graphify/SQLite; o aceite
completo de J-7/G2 continua sujeito às pendências registradas no plano. Concept ID físico não
substitui `(bundleId, noteId)`. Não inserir uma nota via upsert manual e depois
append como duas escritas.

O arquivo OKF e o estado privado aceito são canônicos; índice e grafo são
projeções. A outbox durável revalida autoridade e ordena revisões materiais e de
autorização. `synced` só é emitido após acknowledgement Memory e marcador
durável; indisponibilidade conserva `pending`. Commit local com índice
recuperável não prova sincronização Memory. Revisão mais nova, ACL revogada,
archive ou supressão não permitem ressuscitar a projeção anterior em replay ou
rebuild. Suportes independentes permanecem sujeitos às próprias evidências.

Reforço Journal registra uso útil/evidência deduplicada em estado operacional;
não altera revisão material, importance, confiança, decay ou temperatura.
Scans de leitura/manutenção não reforçam notas. `cold`, archive, `deprecated` e
revisão bloqueadora são inelegíveis ao contexto padrão, inclusive com grafo
pending. Grau zero para manutenção exige cobertura completa autorizada; falta de
grants/dados é `unknown`, nunca prova de isolamento. A autorização por evidência
continua sendo aplicada antes de busca, contagem, travessia e proveniência.

As ADRs [0026](./0026-journal-maintenance-policy.md),
[0027](./0027-journal-cadence-disk.md) e
[0028](./0028-journal-operational-contract.md) formalizam manutenção opt-in,
delegação revogável e retenção `retain-all-until-policy`. Journal aplica sua
quota; Memory/gerações/SQLite compartilhado são observados separadamente, sem
hard limit conjunto. Saturação por dados protegidos bloqueia crescimento e
alerta, sem descarte. Coleta futura de gerações é responsabilidade Memory,
respeita leases e depende da política/gate pertinente; nenhum purge é aprovado.
O [contrato operacional](../../../docs/guides/JOURNAL_MAINTENANCE.md) registra comandos reais,
pause/revogação, estados e limites de backup/restore. Ratificação documental
não ativa produção nem certifica restauração integral ou síntese semântica.

## Revisão — leitura global em lote (2026-11-21)

A leitura global passou a responder várias consultas lexicais em uma única
operação. `MemoryAccess` expõe a capability
`experimental.positronic.memory.match`: um lote de `ViewFilter` lido sob um
único principal e uma única revisão do grafo. O recall opt-in agrupa os termos
e os escopos de um turno em uma chamada, em vez de uma consulta por par
termo/escopo.

No backend de documento, o grafo é materializado e validado uma vez por
operação: o snapshot validado serve todas as consultas da operação e é
liberado com a lease. No backend SQLite, a seleção de candidatos ocorre por
escopo e termo no próprio banco, e apenas os nós, suportes e evidências dos
candidatos são hidratados; o documento integral não é materializado.

Preservados: grants e precedência por principal; remoção de suportes negados
antes de busca, contagem, página e cursor; revisão pública derivada apenas da
projeção autorizada e da geração; opacidade e invalidação dos cursores;
visibilidade observável e ausência de informação não autorizada. A seleção de
candidatos no SQLite é um superconjunto do resultado — o casamento lexical
exato continua valendo sobre a projeção hidratada e nenhuma linha oculta
retorna. Formato de armazenamento, revisão de armazenamento e esquema do
banco não mudaram, e nenhum índice novo foi introduzido.

A revalidação por acesso global passa a conferir a existência do artefato e a
versão de esquema publicada sem materializar o grafo; a leitura que serve o
acesso valida o documento integral, e a inicialização do runtime continua
validando o grafo publicado e bloqueando artefatos incompatíveis sem reparo
nem reset. O recall continua opt-in e a ordem, a precedência e o teto de nós
permanecem os mesmos.
