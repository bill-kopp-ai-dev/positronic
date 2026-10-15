# ADR 0022 — Memoria global com evidencias e suportes autorizados

- **Status:** Accepted; corte MG6 validado em 2026-10-13
- **Date:** 2026-10-13
- **Deciders:** operador + agente
- **Supersedes parcialmente:** ADRs 0014, 0015, 0016 e 0021 quanto a particionamento, autoridade, proveniencia e defaults
- **Plano:** [Memory global](../plans/POSITRONIC_CAPABILITY_MEMORY_GLOBAL_REFACTOR_PLAN.md)

A memoria do agente tem um unico contexto logico global e geracoes em
`$POSITRONIC_HOME/memory`. HOME deriva de Paths no servidor; directory, registry
aberto e filtros nao determinam storage. Graphify permanece default e SQLite
uma escolha explicita, sem failover. Novas geracoes usam schema 3; manifest,
settings e coordinator usam schema 2 com alvo global e backend explicito.
Formatos experimentais anteriores bloqueiam uso do mesmo caminho, sem conversao,
importacao, sobrescrita ou exclusao. Reads ausentes nao criam diretorios.

No grafo, um no estrutural possui ID, dominio, kind e revisao interna. Conteudo,
rotulo e metadata pertencem aos suportes. Cada suporte referencia uma evidencia
versionada, que referencia Origin (session/manual/file, este sob ADR 0024), fingerprint,
revisao de origem, extractorVersion, validade e observadoEm. Transcript integral
nao faz parte do schema. Um no pode ter varios suportes independentes. Atualizar
ou retratar evidencia substitui apenas seus proprios suportes. Suporte manual
continua independente do Dream; rebuild devera preserva-lo na MG3.

IDs derivam de tuplas versionadas e SHA256: observacoes incluem Origin completo
e dominio; entidades incluem dominio/kind/chave semantica qualificada. Nome
lexical sozinho nao constitui chave semantica. Origem irresolvida permanece
`unresolved` e exige principal explicito; nao herda permissao global.

Os grants sao produzidos exclusivamente pelo servidor/MemoryAccess e Policy.
Read, write, traverse e provenance possuem conjuntos separados de projetos,
sessoes e acesso global. Cada suporte exige permissao de sua origem e suas
restricoes session/principal. ViewFilter nunca adiciona grants. A projecao remove
suportes negados antes de busca, contagem, pagina, cursor, conteudo e travessia.
Arestas exigem suporte proprio e ambos os extremos autorizados. Conteudo compartilhado
so e construido a partir de suportes permitidos; sem suporte visivel o no nao
existe para o leitor. Proveniencia pode ser negada mesmo quando conteudo e permitido.
Erros nao carregam IDs/conteudo privado.

Cursores opacos vinculam geracao, projecao autorizada, principal/grants e filtro;
revogacao invalida continuidade. Revisoes publicas de nos derivam apenas da
projecao autorizada e da geracao; revisoes internas permanecem privadas. CAS de
evidencia e CAS do manifest ocorrem dentro do lock/transacao. Leases por request,
seal, intencao duravel de publicacao e retencao das geracoes antigas continuam
obrigatorios. O protocolo de operacoes e recovery sera conectado na MG3.

Dream global com settings CAS inicia desligado, com intervalo de seis horas,
selecao explicita de fontes e budgets limitados a dez lotes, 200 analises e
30 minutos por autorizacao (12.000 caracteres de input/1.024 tokens de output
por analise por default);
recall continua opt-in. Coordenacao por HOME e fontes multiprojeto serao
conectadas na MG3. Delete/recreate exigem permissao administrativa global,
grant `administrative` produzido pelo servidor e Policy `memory_delete` para
alvo global, acknowledgement `DELETE GLOBAL MEMORY` / `RECREATE GLOBAL MEMORY`, revisao e
inclusoes fixadas; filtro visual nao altera alvo. Contratos mutantes antigos
serao recusados na MG4, sem reinterpretacao global.

MG0/MG1 introduzem contratos e primitivas globais. MG2 valida o HOME capturado
no startup, conserva ausencia em leitura e oferece create vazio interno com
lock/CAS. Retira a autoridade de storage por projeto e seus coordenadores Dream;
requests contextuais antigos sao recusados antes de abrir grafos locais. Nao
reinterpretar esses requests como mutacoes globais. Settings/checkpoints locais
nao sao descobertos; fontes de sessao continuam preservadas. Artifacts globais
incompatíveis bloqueiam inicializacao e escrita, sem reparo/reset automatico.

Recuperacao administrativa nao congela a falha de startup: cada acesso global
revalida o storage, mantendo HOME/backend/configuracao capturados ate disposal.
Archive explicito preserva os arquivos legados fora da raiz; nao inicia create
nem chama LLM. A TUI deve tornar visiveis `c` (criacao manual) e `r`
(reconstrucao manual forcada), com budget, CAS e confirmacao. Recreate preserva
suportes manuais e mantem o grafo anterior legivel ate a nova publicacao; nao
depende do agendamento automatico nem da existencia de mudancas pendentes.

O corte global foi concluido na MG6. HTTP, CLI, tools, recall, Dream e Navigator
usam o contrato global; fixtures confirmam que grafos e checkpoints locais
antigos nao sao descobertos, importados nem alterados. A matriz Graphify/SQLite,
o smoke remoto local autenticado, os typechecks e seus limites estao registrados
no [relatorio MG6](../reports/POSITRONIC_MEMORY_GLOBAL_MG6_2026-10-13.md).
Validacao em Docker com volume persistente permanece adiada para depois da
primeira versao estavel do agente.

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
O [contrato operacional](../JOURNAL_MAINTENANCE.md) registra comandos reais,
pause/revogação, estados e limites de backup/restore. Ratificação documental
não ativa produção nem certifica restauração integral ou síntese semântica.
