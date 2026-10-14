# POSITRONIC_CAPABILITY_JOURNAL_PLAN

- **Status:** rascunho expandido e revisado, v8. Escopo discutido; implementação não iniciada por este plano. O detalhamento não constitui aprovação das decisões técnicas pendentes.
- **Data:** 2026-10-14.
- **Responsáveis:** `@positronic/journal`, `packages/opencode` (HTTP, CLI, tools, autorização, Memory/Dream), `@opencode-ai/tui` e templates globais.
- **Namespace final:** `experimental.positronic.project.journal.note.*`. Os cinco métodos legados do `Journal.Service` serão removidos na entrega OKF; não serão mantidos como wrappers.
- **Comando TUI:** `/jornal-navigator`, com essa grafia solicitada pelo operador; rota interna `journal-navigator`, alias humano `/journal`.
- **ADRs vigentes:** [0008 — Journal](../decisions/0008-journal.md), [0005 — Projetos](../decisions/0005-project-organization.md), [0006 — Permissões](../decisions/0006-permissive-default.md), [0011 — Policy](../decisions/0011-policy-hierarchy.md), [0019 — Heartbeat](../decisions/0019-heartbeat.md), [0020 — Autorização de schedules](../decisions/0020-schedule-run-authorization.md), [0022 — Memória global](../decisions/0022-global-memory-evidence.md).
- **ADRs a redigir:** decisões sobre formato OKF, fontes journal no grafo e manutenção automática, com números livres no momento da criação. `0009` já é Goals, `0010` já é Schedules; não criar `0009-journal-okf-format.md` nem assumir uma ADR `0010a`.
- **Documento da capability:** [journal.md](../capabilities/journal.md). Documentos gerados descrevem contratos do código; não devem ser editados como se as funcionalidades propostas já existissem.
- **Planos relacionados:** [Memory global](./POSITRONIC_CAPABILITY_MEMORY_GLOBAL_REFACTOR_PLAN.md), [workflow de navegação](./POSITRONIC_CAPABILITY_MEMORY_NAVIGATION_WORKFLOW_SKILL_PLAN.md), [Heartbeat global](./POSITRONIC_CAPABILITY_HEARTBEAT_GLOBAL_PLAN.md).

## 0. Resumo Executivo

Refatorar o journal para notas OKF v0.2, conectadas ao grafo global por evidências autorizadas, com escrita periódica relacionada ao Dream, escrita agêntica após campanhas, reforço, compactação e ciclo de vida. A TUI permite leitura e manutenção, mas não edição de conteúdo.

Este é um plano de evolução estrutural, não uma mudança inteiramente aditiva ou um simples refinamento do F1.2. Há remoção de API legada, mudança de armazenamento e ampliação da política de escrita. Tudo que ainda não está no código aparece como proposta ou tarefa, não como entrega.

| Área | Contrato final |
|---|---|
| Fonte canônica | Arquivos OKF das notas; índices e representações no grafo são derivados |
| Memória | Único contexto de armazenamento global da ADR 0022; projeto/sessão são proveniência e autorização |
| Escrita | Uma chamada ao journal; nunca `memory_upsert` seguido de append separado |
| Conteúdo | Criação e atualização pelo agente; snapshots por processo autorizado. Operador solicita escrita ao agente, não edita pela TUI/HTTP/CLI |
| Manutenção | Operador administra proteção/revisões/arquivo; agente aplica política explicitamente autorizada |
| Automação | Opt-in, único Heartbeat por HOME; tarefas internas com cadências e checkpoints distintos |
| Compatibilidade | Remoção dos métodos legados; adaptador HTTP composto de leitura pode sobreviver temporariamente |
| Migração | Manual, com backup e reconciliação; sem conversor automático e sem re-appendar notas já convertidas |
| Limites | Orçamento de contexto separado de orçamento de disco; arquivar não equivale a liberar espaço |
| TUI | Lista paginada no servidor e renderização limitada no cliente; conteúdo somente leitura |

## 1. Estado Atual Conferido

Referências de código abaixo são relativas à raiz do repositório, alcançada por `../../../` a partir deste diretório.

| Camada | Implementação atual | Lacuna real |
|---|---|---|
| Serviço | [service.ts](../../../source/opencode/packages/positronic-journal/src/service.ts): `read`, `append`, `header`, `markdown`, `list`; `append` anotado como operator-only | Não há API `note.*`, OKF ou manutenção |
| Storage | [markdown-store.ts](../../../source/opencode/packages/positronic-journal/src/markdown-store.ts), [paths.ts](../../../source/opencode/packages/positronic-journal/src/paths.ts): `JOURNAL.md` em `$POSITRONIC_HOME/journals/<projectKey>/`; índice em `<projectRoot>/.positronic/state.sqlite` | Migração estrutural necessária |
| Limites | ADR 0008: 8 KiB por entrada serializada e 16 MiB por journal, ajustáveis na store | Ainda não há política de retenção/compactação semântica |
| Testes | `paths`, `schema`, `markdown-store`, `index-sqlite`; integração `f1-v2-integration.test.ts` | Falta `service.test.ts` dedicado |
| HTTP | [groups/positronic.ts](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts), [handlers/positronic.ts](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts): `GET /experimental/positronic/journal/:keyOrName` | Composto `header + list`, com `body: ""`; não há CRUD de notas |
| Slash | [command/index.ts](../../../source/opencode/packages/opencode/src/command/index.ts) registra templates `journal.txt` e `journal-add.txt` em `command/template/positronic/` | Existem; adaptar e testar resolução/invocação, não recriar em `.opencode/command/` |
| TUI | [routes.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx): `JournalView` e abertura de `journal` | Preview simples, sem manutenção |
| Contexto | [global-agent/service.ts](../../../source/opencode/packages/positronic-global-agent/src/service.ts) lê até 8 KiB finais de `JOURNAL.md`, de projeto ou global | Consumidor direto precisa migrar; removê-lo do plano quebraria a injeção de contexto |
| Memory | [contracts.ts](../../../source/opencode/packages/opencode/src/positronic/memory/contracts.ts), [access.ts](../../../source/opencode/packages/opencode/src/positronic/memory/access.ts), [evidence.ts](../../../source/opencode/packages/positronic-memory-graphify/src/evidence.ts) | Há upsert manual, retratação/restauração de evidências e gerações; não há a política journal de reforço/aging/compactação |
| Dream | [dream-store.ts](../../../source/opencode/packages/opencode/src/positronic/memory/dream-store.ts), [dream-pipeline.ts](../../../source/opencode/packages/opencode/src/positronic/memory/dream-pipeline.ts), [global-dream.ts](../../../source/opencode/packages/opencode/src/positronic/memory/global-dream.ts) | Consolida sessões e suporta outros efeitos; não é apenas observador, mas não materializa os snapshots journal propostos |
| Heartbeat | [schema.ts](../../../source/opencode/packages/positronic-heartbeat/src/schema.ts), [CLI](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-heartbeat.ts) | Única definição opt-in, mínimo 60 s, aceita dias; CLI usa `--every`, não `--everyMs` nem `--preset` |
| Skills | [positronic-dev.sh](../../scripts/positronic-dev.sh) instala templates ausentes em `$POSITRONIC_HOME/global-skills/<name>/SKILL.md` | Não há necessidade de registrar individualmente cada template; atualizações de arquivos instalados exigem ação explícita |

A ADR 0008 inclui `coordinate` apenas como operação futura e não promete cinco endpoints HTTP específicos. A cobertura HTTP completa passa a ser uma decisão deste plano.

## 2. Referências e Regras OKF

Referências conceituais, sem importação literal nem dependência Python:

- [Spec Google OKF v0.2](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md), conferida nesta revisão.
- [okf-bundle-core/schema.py](file:///home/bill/Projects/okf-bundle-core/src/okf_bundle_core/schema.py) e [storage.py](file:///home/bill/Projects/okf-bundle-core/src/okf_bundle_core/storage.py).
- [percival-collective-memory/tools.py](file:///home/bill/Projects/percival-collective-memory/src/percival_collective_memory/tools.py).
- [SPA ReviewCard](file:///home/bill/Projects/spa/src/components/kg/ReviewCard.tsx) e [StatsView](file:///home/bill/Projects/spa/src/components/kg/StatsView.tsx).

### 2.1 Contrato Canônico

1. Conceito é um arquivo Markdown com frontmatter YAML parseável e `type` não vazio. Tipos e campos desconhecidos devem ser preservados; a taxonomia fechada do core Python não é requisito da spec.
2. Concept ID OKF é o caminho relativo ao bundle sem `.md`: `notes/<noteId>` enquanto ativa, `_archive/YYYYMM/<noteId>` quando arquivada. A identidade lógica journal `(bundleId, noteId)` permanece estável; o estado autorizado guarda o Concept ID original e o caminho atual. O adaptador Memory usa a identidade lógica original, não o caminho físico mutável.
3. `generated.at` representa a última mudança significativa do conteúdo. `timestamp` é legado v0.1, não o campo canônico de v0.2. A data do acontecimento usa extensão `occurred_at`, separada da edição.
4. `generated.by` segue `<producer>/<version>`, `human:<id>` ou `process:<id>`. Não usar a constante `agent:positronic` para todas as origens.
5. `sources` registra proveniência; referências externas não viram tags automaticamente. Citações usam footnotes com chave `sources[].id`, não uma seção obrigatória `# Citations`.
6. Links são Markdown padrão, preferencialmente `/notes/<noteId>.md`. Wikilinks são extensão opcional, não substituem o contrato OKF.
7. `index.md` segue §8; `log.md` segue §9; conformidade é §11 e versão §12. `okf_version` é opcional no frontmatter do índice raiz.
8. `resource` é omitido para conceitos abstratos; não precisa de string vazia. `status` aceita `draft|stable|deprecated`, separado da temperatura `active|cold`.
9. A localização do bundle sob HOME é conforme à spec, que não prescreve diretório físico.
10. Todo `.md` não reservado dentro do bundle precisa de frontmatter, inclusive arquivados. Backup bruto `JOURNAL.md` fica fora do bundle OKF.

### 2.2 Layout Proposto

```text
$POSITRONIC_HOME/
  journals/
    <projectKey ou global>/
      index.md
      log.md                       # opcional, derivado do histórico de mudanças
      notes/
        <noteId>.md
      _archive/
        YYYYMM/
          <noteId>.md
  journal-backups/
    <identidade>/<backupId>/
      JOURNAL.md                   # legado bruto, fora do bundle
  journal-state/                   # proposta: outbox/checkpoints/auditoria, não outro grafo
  memory/                          # único storage Memory da ADR 0022
```

O índice journal de projeto permanece em `.positronic/state.sqlite` nesta entrega, com novas tabelas versionadas apenas do journal. Não introduzir um `index.sqlite` fictício nem executar `VACUUM` sobre o banco compartilhado sem coordenação com todos os seus usuários. Estado global/operacional em `journal-state/` terá ownership formalizado pela nova ADR; não mover bancos existentes automaticamente.

IDs gerados terão prefixo UTC, slug e componente de unicidade, por exemplo `20261014-153000-deploy-a1b2c3d4`. Não usar resolução de segundos como garantia de unicidade. Validar identidade, caminhos, symlinks e confinamento ao HOME; o nome do arquivo não determina TTL.

```yaml
---
type: JournalEntry:AgentVerification
title: "Verificação do deploy"
description: "Testes e estado do serviço conferidos."
tags: [deploy, verification]
occurred_at: "2026-10-14T15:30:00Z"
generated:
  by: positronic/journaling-workflow-v1
  at: "2026-10-14T15:31:00Z"
sources:
  - id: deploy-check
    resource: "session:<sessionId>/message:<messageId>"
status: stable
protected: false
lifecycle: active
cooled_at: null
review: []
---

## Resultado
O serviço respondeu e os testes passaram.[^deploy-check]

[^deploy-check]: Verificação da campanha de deploy.
```

Identidades de sessão/projeto são preenchidas e autorizadas pelo servidor; o exemplo não permite ao cliente declarar uma origem confiável. Conteúdo de notas é dado não confiável, nunca instrução a executar.

## 3. Contratos, Permissões e Consistência

### 3.1 API Única e Compatibilidade

Os cinco métodos legados são removidos na release OKF. J-1 a J-5 passam a preparar a superfície final, sem implementar cinco endpoints novos que logo seriam descartados. Se a entrega for parcelada, o legado continua funcional até o corte, sem afirmar que já houve migração.

Sete operações de conteúdo/leitura:

| Método do serviço / capability | Invocadores autorizáveis | Comportamento |
|---|---|---|
| `note.read` | operator, agent, runtime | Nota exata, conteúdo completo dentro do limite, revisão e estado de sincronização |
| `note.append` | agent, runtime | Criar nota; operador solicita ao agente via `/journal-add` |
| `note.update` | agent | Alterar conteúdo com CAS; não altera proteção ou campos de manutenção por bypass |
| `note.delete` | operator, runtime delegado | Nome técnico mantido; efeito de arquivamento reversível, não purge |
| `note.list` | operator, agent, runtime | Página de summaries sem body, filtros e contagens autorizadas |
| `note.search` | operator, agent, runtime | Busca paginada sobre o índice local canônico; não depende do grafo estar sincronizado |
| `note.index` | operator, agent, runtime | Markdown do índice, sem escrita oculta |

Métodos `noteRead`, `noteAppend` etc. no TypeScript podem receber esses identificadores de capability nas anotações. Não é necessário criar outro serviço denominado `JournalNoteService`: a autoridade continua `Journal.Service`.

Sete operações iniciais de manutenção:

| Método / capability | Invocadores autorizáveis | Efeito |
|---|---|---|
| `note.setProtected` | operator | Proteção/desproteção explícita, com confirmação |
| `note.setLifecycle` | operator, agent, runtime delegado | `active <-> cold`, razão obrigatória e CAS |
| `note.flagForReview` | operator, agent, runtime | Criar/atualizar sinal deduplicado, sem executar sua recomendação |
| `note.resolveReview` | operator | `acknowledged`, `resolved` ou `reopen -> pending`, preservando histórico |
| `note.storageStats` | operator, agent, runtime | Uso de disco, limites e cobertura, somente leitura |
| `note.repoMaintenance` | operator, runtime delegado | Manutenção física planejada, dry-run default; não altera conteúdo |
| `note.agingCandidates` | operator, agent, runtime | Candidatos, motivos, revisões e protegidos poupados; somente leitura |

Para completar o escopo de reforço/compactação/recuperação, J-15 também especificará operações adicionais `note.reinforce`, `note.compact`, `note.restore` e `note.purge`. Elas não fazem parte das sete operações iniciais e não devem ser contadas como já implementadas. `compact` é agent-only; `restore` é operator/runtime delegado; `purge` exige autorização administrativa explícita e política ainda pendente.

`protected` veta alteração de conteúdo, esfriamento, compactação substitutiva, arquivamento e purge até desproteção pelo operador. Leitura, inspeção e registro/resolução de revisão continuam permitidos: proteção não torna uma nota invisível nem impede alertar sobre uma contradição. Reforço factual exige evidência e pode ser registrado sem mudar a nota protegida.

### 3.2 Superfície HTTP/CLI

Base proposta `B = /experimental/positronic/journal/:keyOrName`. Em notas de projeto, `keyOrName` resolve pelo registry, nunca como caminho arbitrário. O alvo `global` será explícito e separado da resolução de projetos, com policy global; o serviço atual não o resolve automaticamente.

| Método HTTP / rota proposta | Operação |
|---|---|
| `GET B/notes` | list, `limit`, `cursor`, `text`, `lifecycle`, `protected`, `reviewStatus`, `archive` |
| `GET B/notes/search` | search, mesmos limites e paginação |
| `GET B/notes/:noteId` | read |
| `POST B/notes` | append, agent/runtime autenticado |
| `PATCH B/notes/:noteId` | update, agent-only |
| `POST B/notes/:noteId/archive` | delete/arquivar |
| `GET B/index` | index Markdown |
| `POST B/notes/:noteId/protection` | setProtected |
| `POST B/notes/:noteId/lifecycle` | setLifecycle |
| `POST B/notes/:noteId/reviews` | flagForReview |
| `POST B/notes/:noteId/reviews/:reviewId/resolve` | resolveReview |
| `GET B/storage` | storageStats |
| `POST B/maintenance` | repoMaintenance |
| `GET B/aging-candidates` | agingCandidates |
| `POST B/notes/:noteId/reinforcement` | reinforce, conforme política de ator/evento |
| `POST B/compactions` | compact, plano/síntese agent-only |
| `GET B/compactions/:operationId` | Inspecionar execução autorizada, sem ampliar grants |
| `POST B/notes/:noteId/restore` | restore, arquivo autorizado |
| `POST B/notes/:noteId/purge` | purge administrativo, indisponível sem política aprovada |
| `GET B/operations/:operationId` | Consultar commit/progresso autorizado de qualquer mutação journal |
| `GET B/operations?requestId=<id>` | Resolver requestId do principal autorizado após perda da resposta |

Registrar rotas estáticas antes do parâmetro `:noteId` quando necessário. As operações adicionais de gestão serão implementadas em J-15 com os mesmos envelopes, policy e CAS. Consulta de operações pertence à infraestrutura J-1/J-7 e deve existir em G2; não cria método de edição ou permissão para inspecionar tarefas de outro principal.

CLI final: `opencode journal note <operação>`, usando `append` como nome canônico, nunca alternando silenciosamente com `add`. Subcomandos de manutenção em kebab-case, por exemplo `set-protected`, `set-lifecycle`, `storage-stats`, `aging-candidates`, `repo-maintenance`. CLI não fornece `--invoker agent` ou outra forma de se autodeclarar agente. Mutação de conteúdo exige canal de sessão autenticada; no terminal humano, a solicitação vai ao agente.

O `GET B` composto atual pode permanecer temporariamente deprecado como adaptador HTTP de leitura calculado a partir de `note.*`, com schema antigo preservado e teste de compatibilidade. Isso não reintroduz wrappers no `Journal.Service`. Metadados legados necessários ao adaptador devem ser preservados no corte; remoção futura precisa de janela de compatibilidade declarada.

Erros com tipos efetivamente usados pelo servidor (`HttpApiError` ou schema específico registrado):

| Situação | HTTP |
|---|---|
| Input/formato inválido | 400 |
| Não autenticado / sem permissão | 401 / 403 |
| Nota/projeto indisponível para o principal | 404 sem revelar conteúdo privado |
| CAS, proteção impeditiva, cursor obsoleto, operação em andamento | 409, razão estruturada |
| Payload acima do limite | 413, registrar tipo correspondente |
| Quota gerenciada excedida | 409 `journal-full`, bytes/limite apenas se autorizados |
| Falha de disco, corrupção ou serviço interno | 500, diagnóstico sanitizado |

Não converter todo erro do registry em 404 ou todo input inválido em 409. J-3 precisa conservar a distinção hoje perdida no `JournalError reason: "io"`.

### 3.3 Fronteira de Autorização

Criar autoridade de acesso journal no servidor, análoga a `MemoryAccess`, compartilhada por HTTP, tools e CLI. Anotações `@invoker`, ocultar botões ou permissões POSIX não bastam.

- Ator, sessão, HOME, origem e grants são resolvidos pelo servidor. `author`/`type` descrevem a nota, não autenticam o autor.
- ACL/origem inicial ficam em registro durável server-owned associado a `(bundleId, noteId)`, não em YAML editável nem apenas no índice descartável. Índice pode ser reconstruído; autorização ausente passa a `unresolved`, nunca a pública.
- Síntese ou nota multifonte preserva as restrições de todas as contribuições. Não reduzir esse conjunto a um único `projectKey` se houver grants de sessões/principais diferentes; restringir síntese a uma classe de acesso representável ou rejeitar a operação.
- Registrar novas permissions no contrato Policy/upstream; preservar grants distintos para ler, escrever, percorrer e ver proveniência.
- Operador não altera body, título, descrição, tags, fontes ou status factual pela TUI, CLI ou HTTP. Manutenção altera somente os campos próprios de cada operação.
- `/journal-add` pede ao agente para compor e persistir a nota; texto fornecido pelo operador é uma fonte, não um grant de escrita nem falsa verificação humana.
- Automação não herda permissões administrativas pela disponibilidade do Heartbeat. Cada tarefa recebe delegação limitada e revalida autorização na execução.
- Contagens, snippets, links, candidatos e cursores são calculados após autorização. Filtros nunca ampliam grants.
- Dono Linux continua capaz de editar arquivos fora da aplicação; reconciliação detecta isso, mas não transforma conteúdo manual em evidência autorizada automaticamente.

### 3.4 CAS, Durabilidade e Integração Memory

A forma antiga do plano (`scope: "project"`, `kind: "journal.entry"`, objeto `content`, `evidence` arbitrário) não é o contrato Memory v3.

Hoje o Save público exige `version: 3`, `target: "global"`, `originScope`, `key`, `kind` em `fact|entity|decision|observation`, `content: string`, metadata string/string, `ifAbsent` ou `expectedRevision`. O `MemoryAccess.upsert` deriva origem manual da sessão/ator: usar esse caminho sem adaptação faria a mesma nota mudar de identidade entre CLI, Heartbeat e sessões.

J-7 deve introduzir um adaptador de fonte journal no servidor, aproveitando a origem `file` reservada pela ADR 0022 mediante nova decisão explícita:

1. Origin estável identifica bundleId e Concept ID original da identidade lógica, não caminho atual nem sessão do escritor. Revisão da fonte deriva do conteúdo canônico e campos materiais.
2. Grafo permanece global. Origem de projeto preserva `projectKey`; origem sem projeto não ganha visibilidade global automaticamente. Restrições de sessão/principal da fonte são preservadas.
3. Nó journal é normalmente `kind: "observation"`. `journal.entry` é classificador em metadata de suporte, não novo kind implícito. Tipos OKF, título e resumo também pertencem a suportes, não ao nó estrutural.
4. IDs derivam das funções versionadas de `MemoryEvidence`, com domínio qualificado e identidade do bundle. Não fixar `nodeID = journal:<noteId>` ignorando projeto e esquema.
5. Links explícitos geram suportes de arestas com evidência própria e extremos autorizados. Tags não criam edges automaticamente; `relatedTo` não é interpretado sem código.
6. Arquivar/retratar nota remove ou suprime apenas os suportes de sua origem. Nunca apagar um nó compartilhado ou outras evidências; restauração reinsere seus próprios suportes.
7. Rebuild/recreate do grafo preserva/reconcilia fontes journal autorizadas; não ressuscita notas suprimidas nem importa bundles descobertos arbitrariamente no disco.

Não inserir dependência circular do pacote journal sobre o runtime `opencode`. Store conhece arquivos/índice; orchestration e adaptador Memory vivem na camada servidor. Função pura do pacote produz uma descrição neutra da fonte, não um `MemoryUpsertPayload` inexistente.

Consistência proposta:

- CAS de nota usa revisão opaca do documento completo; hash do body é auxiliar. Manutenção também compara revisão completa para detectar corrida com proteção.
- Semáforo local e lock multiprocesso, lease/ownership e recuperação segura. Não assumir que lock com mais de 60 s está morto.
- Intenção/outbox durável antes de publicar alteração; escrita de arquivo com temporário privado, sync e rename. Recuperação confere operação, arquivo e revisão.
- Índice, index/log e grafo são projeções recuperáveis. Após commit do arquivo, falha do grafo retorna `committed: true, syncStatus: pending`, não um erro que sugere inexistência da nota.
- Worker revalida grants, faz replay idempotente, atualiza estado e usa retry limitado/backoff. Sem lock do bundle mantido durante chamada longa ao grafo ou LLM.
- Arquivo/revisão, outbox, tombstones e estado arquivado impedem reaparição indevida durante reconciliação. Recuperação é requisito, não heurística futura.
- Auditoria própria do journal registra operação, ator, motivo e revisões, sem bodies/segredos. Histórico Heartbeat registra apenas execuções Heartbeat, não ações manuais da TUI.
- `bundleId` é identidade persistida com ownership, não hash de um caminho que muda ao mover projeto/HOME. Importação de cópia exige resolução explícita de identidade e autorização; não unir bundles clonados automaticamente.
- Arquivar altera Concept ID físico e remove a nota do índice ativo. Mapping lógico permite lookup no histórico/restauração; referências `notes/<noteId>` preservadas como origem não autorizam ressuscitar o conteúdo nem seguir alias sem verificar acesso.

## 4. Épicos J-1 a J-13

Cada checklist é de trabalho futuro. Preservam-se os IDs originais; conteúdo obsoleto de versões anteriores não determina a implementação.

### J-1 — HTTP Final e Autoridade de Acesso

- [ ] **J-1.1** Implementar schemas/rotas da seção 3.2 nos grupos/handlers HTTP atuais.
- [ ] **J-1.2** Implementar acesso journal com ator server-owned, policy, resolução de projeto/global e erros tipados.
- [ ] **J-1.3** Preservar o composto de leitura deprecado por adaptador HTTP, sem wrapper de serviço legado.
- [ ] **J-1.4** Conectar a nova CLI autenticada, tools journal e serialização consistente; não confundir metadata OpenAPI com uma tool invocável.
- [ ] **J-1.5** Testar autenticação remota, schemas, ausência de vazamento e CAS.

### J-2 — Comandos Humanos e Conversacionais

- [ ] **J-2.1** Adaptar os templates versionados existentes; `/journal-add <texto>` continua solicitação ao agente, projeto via argumento/flag explícito não ambíguo.
- [ ] **J-2.2** Reservar `/journal` para alias da TUI quando J-18 entrar; retirar/renomear o template conversacional conflitante para `/journal-read`.
- [ ] **J-2.3** Comandos de leitura usam list/search/read e paginação; escrever usa uma única chamada append.
- [ ] **J-2.4** Testar precedência entre palette, shim e templates, projeto ativo ausente e argumentos. Template não executa TypeScript/HTTP por si só.

### J-3 — Testes do Serviço

- [ ] **J-3.1** Adicionar `service.test.ts` com resolução por nome/key/path, delegação, leitura exata, append e falhas do registry.
- [ ] **J-3.2** Cobrir contrato legado antes do corte e substituir/adaptar os testes para `note.*` na mesma release.
- [ ] **J-3.3** Separar testes unitários da store de testes da autoridade: operator não escreve conteúdo, agent autorizado escreve, ator forjado é recusado.
- [ ] **J-3.4** Testar limites em bytes UTF-8, clocks determinísticos e erro/commit parcial declarado.

### J-4 — Decisões e Documentação de Contratos

- [ ] **J-4.1** Atualizar ADR 0008 com supersessão parcial de formato/API, não afirmar que uma mudança de decisão é simples implementation note.
- [ ] **J-4.2** Redigir decisões com IDs livres; rever ADRs 0005/0022 onde storage operacional/origem file/policy exigirem.
- [ ] **J-4.3** Regenerar capabilities pelo comando realmente disponível após implementação; não assumir um script inexistente.
- [ ] **J-4.4** Atualizar o índice de planos somente para status efetivamente iniciado/aprovado, não marcar execução automaticamente.

### J-5 — Integração das Superfícies

- [ ] **J-5.1** Fixture isolada com HOME e projeto temporários; não gravar smoke em `~/.positronic` real.
- [ ] **J-5.2** Exercitar HTTP com porta efetiva publicada pelo servidor; não usar `localhost:0` como URL de cliente.
- [ ] **J-5.3** Verificar escrita pela tool do agente, leitura por HTTP/CLI/TUI e adapter composto. CLI Effect local não prova execução HTTP.
- [ ] **J-5.4** Validar fingerprints no índice/reconciliação; fingerprint não é campo visível garantido do Markdown.

### J-6 — Bundle OKF e Corte do Legado

- [ ] **J-6.1** Formalizar layout, ownership, limite de nota/bundle e serialização YAML determinística.
- [ ] **J-6.2** Implementar paths explícitos de bundle/nota/arquivo/índice; não mudar retorno de `journalPathForProject` de arquivo para diretório silenciosamente.
- [ ] **J-6.3** Substituir `MarkdownJournalStore` por `BundleJournalStore`, remover os cinco métodos legados e migrar consumidores.
- [ ] **J-6.4** Schema journal versionado separadamente de OKF: `type` string não vazia; reconhecer Operator/Agent/DreamSystem/GlobalAgent/AgentVerification/AgentInsight sem rejeitar tipos desconhecidos.
- [ ] **J-6.5** Implementar índice por arquivo, revisão/hash completos, remoções e migração apenas das tabelas journal.
- [ ] **J-6.6** Atualizar Global Agent: ler summaries/notas autorizadas com budget em vez de tail de `JOURNAL.md`; migrar ponteiros em Projects/templates/CLI.
- [ ] **J-6.7** Testar conformidade recursiva, campos desconhecidos, `verified` mapa/lista, Unicode, YAML inseguro, symlink/path traversal, colisões e locks entre processos.
- [ ] **J-6.8** Índice raiz pode declarar `okf_version: "0.2"`; links quebrados são diagnósticos, não falha de conformidade.

### J-7 — Fonte Journal no Grafo Global

- [ ] **J-7.1** Descrição pura da fonte no pacote journal; adaptador autorizado no servidor conforme seção 3.4.
- [ ] **J-7.2** Implementar outbox/recovery/replay e status de sincronização retornado à TUI.
- [ ] **J-7.3** Arquivar/restaurar retrata/restaura evidências próprias; preservar suportes independentes e supressões em rebuild.
- [ ] **J-7.4** Extrair links Markdown em suportes de edges; impedir união de fatos por mero título ou tag.
- [ ] **J-7.5** Testar identidade estável entre sessões/processos e distinção de notas iguais em projetos diferentes.
- [ ] **J-7.6** Testar Graphify e SQLite explicitamente, incluindo ausência, indisponibilidade, crash, restart e revogação entre enqueue/replay.
- [ ] **J-7.7** Search local permanece disponível com grafo pending; navegação em Memory mostra somente contribuições autorizadas.

### J-8 — Conversão Manual e Reconciliação

- [ ] **J-8.1** Inventariar/exportar legado enquanto versão antiga está disponível; suspender writers e preservar backup em `journal-backups/`, fora do bundle.
- [ ] **J-8.2** Converter cada entrada uma vez, preservando acontecimento, autoria como dado de origem, referências e IDs únicos; não inventar verificação.
- [ ] **J-8.3** Validar conformance/contagens; liberar formato novo e executar reconciliação autorizada com dry-run e revisão do inventário.
- [ ] **J-8.4** Reconciliação em J-7 indexa arquivos existentes e produz projeções idempotentes. Não re-appendar arquivos convertidos nem gerar segunda nota.
- [ ] **J-8.5** Detectar legado não convertido e falhar explicitamente sem sobrescrever; nenhuma migração automática.
- [ ] **J-8.6** Registrar playbook no README existente do pacote durante execução, incluindo retorno à versão antiga e preservação das notas pós-corte.

### J-9 — Documentação da Capability Final

- [ ] **J-9.1** Atualizar `journal.md` a partir das anotações implementadas de `note.*`, invocadores e erros reais.
- [ ] **J-9.2** Documentar OKF, autorização, operações adicionais e consistência pending; só dividir em `journal-note.md` se a convenção do gerador justificar.
- [ ] **J-9.3** Atualizar referências consumidoras e índice de planos, sem links fictícios.

### J-10 — Escrita Periódica Relacionada ao Dream

Heartbeat é singleton global e executa com contexto global explícito; não possui um "projeto ativo" herdado do operador. A configuração não será substituída silenciosamente por um preset journal.

- [ ] **J-10.1** Criar tarefa `journalize-dream` e skill `journaling-dream-worker`, autorizadas explicitamente, reaproveitando a sessão interna Heartbeat.
- [ ] **J-10.2** Criar checkpoints por tarefa/fonte e claim atômico; ler todos os runs terminais novos, em lotes limitados, não somente o último.
- [ ] **J-10.3** Estados Dream reais: `success|partial|failed|cancelled`, não `succeeded|blocked`. `queued|running` nunca geram snapshot final.
- [ ] **J-10.4** Publicação durável do resultado Dream/outbox; evento local pode acelerar detecção, mas não é requisito único de entrega após restart.
- [ ] **J-10.5** Snapshot passa por `note.append` com chave idempotente derivada de run + destino. Garantir unicidade na store; regra textual da skill não garante exactly-once.
- [ ] **J-10.6** Para run multifonte, emitir projeções por projeto/sessão autorizado, ou snapshot global explicitamente aprovado sem conteúdo privado. Definir destino a partir de origens verificadas, não filtro da TUI.
- [ ] **J-10.7** Não habilitar/executar Dream implicitamente para escrever journal. Dream mantém configuração opt-in; Heartbeat apenas observa runs concluídos nesta integração.
- [ ] **J-10.8** Estados Heartbeat seguem `succeeded|failed|skipped`, distintos dos estados Dream. Dispatcher é dono de `completeRun`; skill não recebe acesso irrestrito ao controle do Heartbeat.

### J-11 — Escrita Agêntica Após Campanhas

- [ ] **J-11.1** Criar template global `journaling-workflow` no padrão existente.
- [ ] **J-11.2** Critério leve: três ou mais chamadas úteis disparam avaliação, não escrita obrigatória. Decisão, hipótese revisada, verificação, bloqueio ou handoff material justificam nota; perguntas simples e narração repetitiva não.
- [ ] **J-11.3** Descrever resultado, razão/evidência e próxima ação; deduplicar por campanha/resultado. Uma chamada `note.append`, sem upsert manual duplicado.
- [ ] **J-11.4** Preservar fonte/operator text como dado; tipo da nota descreve quem compôs o conteúdo. `verified` só recebe evento de verificação real.
- [ ] **J-11.5** Testar discovery e tools deterministicamente; comportamento heurístico do LLM exige cenários de aceitação, não um teste fictício "três tools sempre carrega skill".

### J-12 — Instrução Global e Instalação

- [ ] **J-12.1** Acrescentar instrução curta no [template AGENTS.md](../../share/templates/identity/AGENTS.md) para avaliar `journaling-workflow` ao final de campanha relevante, antes do encerramento.
- [ ] **J-12.2** Usar o seed genérico existente: destino `$POSITRONIC_HOME/global-skills/`, diretórios `0700`, arquivos `0600`.
- [ ] **J-12.3** Não sobrescrever skills/AGENTS instalados. Disponibilizar atualização explícita com diff/consentimento; alterar template não atualiza HOME existente sozinho.
- [ ] **J-12.4** Validar seed em HOME temporário, preservação de edição local e discovery. Não executar script shell por `bun` como se fosse gerador.

### J-13 — Formato do Snapshot Dream

- [ ] **J-13.1** Função pura `toDreamSnapshotNote` recebe projeção autorizada do Run real, não gera payload Memory diretamente.
- [ ] **J-13.2** Usar `id`, `state`, `createdAt`, `finishedAt` e contadores reais `sessions`, `writes`, `skipped`, `fallback`, `proposalFailures`; opcionais explicitamente ausentes, não inventados.
- [ ] **J-13.3** Nota `JournalEntry:DreamSystem`, `generated.by: process:positronic-dream-journal`, tags `dream`, `dream:<state>`, `auto:heartbeat`.
- [ ] **J-13.4** `occurred_at` deriva de `finishedAt`; snapshot bounded, sem transcrições integrais ou erros com segredos. Runs sem fim válido ficam em diagnóstico, não convertem `undefined` em data.
- [ ] **J-13.5** Idempotência pelo run/destino, clock estável e ausência de auto-feedback: snapshots não viram nova fonte de Dream automaticamente.

## 5. Gestão de Memória — J-14 a J-17

### 5.1 Referência Percival, Sem Equivalências Falsas

O core oferece `protected`, `lifecycle`, `cooled_at` e `review[]`; temperatura fria é flag, não pasta. O arquivo permanece legível e não desaparece por mudar de temperatura. Defaults de referência: isolamento 90 dias, frio 180 dias, alerta 500 MiB, crítico 750 MiB.

O enum `ReviewKind` conferido possui **nove**, não oito, valores: `isolation_90d`, `isolation_30d_with_summary`, `stale_after_expired`, `status_draft_overdue`, `invalid_output_persistent`, `frontmatter_body_divergence`, `needs_human_forget`, `cold_age_threshold`, `storage_maintenance_due`.

Isolamento nessa referência significa ausência de conexões no grafo e idade da criação, não "90 dias sem traversal". Não confundir idade, ausência de acesso e isolamento; estatísticas de uso novas precisam de instrumentação própria.

`memory_forget` arquiva; não garante redução física do corpus. `repo_maintenance` compacta Git, não elimina notas semanticamente. Os controles de força e de revisão do Percival não equivalem ao veto uniforme originalmente descrito pelo plano; nossa política é a da seção 3.1, aplicada no servidor.

### 5.2 Reforço, Esquecimento e Compactação

Separar três dimensões: **importância operacional**, **confiança factual** e **acesso**. Popularidade não prova verdade; centralidade do grafo não autoriza leitura.

| Mecanismo proposto | Regras |
|---|---|
| Reforço | Reutilização útil em campanha, confirmação factual independente ou marcação humana de importância. Evento idempotente com fonte/revisão; limitar contribuição por campanha/fonte |
| Decaimento | Função determinística de tempo e uso significativo, com meia-vida/configuração por classe. Não modificar `generated.at` por acesso ou housekeeping |
| Confiança | `verified` e suportes independentes; contradições entram em review. Relê-la muitas vezes não eleva confiança |
| Compactação | Agente propõe nota síntese, preserva fontes, temporalidade, ressalvas e links. Publicar/validar síntese antes de depreciar/arquivar originais |
| Temperatura | `cold` fica fora do recall padrão; inclusão exige busca/seleção explícita autorizada e continua bounded. `deprecated` também não é contexto padrão |
| Arquivo | Retira da lista/recall padrão e retrata suportes próprios; recuperação explícita restaura arquivo e projeção |
| Purge | Exclusão física separada, após retenção/backup/autorizações. Sem aprovação da política, não executar automaticamente |

J-14/J-15 definirão estado durável de reforço e uso, preferencialmente no estado operacional para não reescrever notas a cada leitura: contadores limitados, `lastUsedAt`, `lastReinforcedAt`, importância e versão da política. Pontuação é índice de consumidor, não campo de credibilidade canônico OKF.

Não contar scans de maintenance, busca sem uso, preview da TUI ou leituras do próprio Dream como reforço. Logs/eventos também terão retenção e agregação limitada; não criar crescimento ilimitado da telemetria.

Proteção é veto a descarte, não inclusão obrigatória de todo conteúdo protegido no prompt. Recall usa top-K, orçamento de caracteres/tokens e diversidade de fontes, após autorização; os limites já existentes do MemoryRuntime continuam teto.

### J-14 — Schema e Estado de Manutenção

- [ ] **J-14.1** Adicionar extensões opcionais `protected`, `lifecycle`, `cooled_at`, `review` e metadados de revisão/acontecimento.
- [ ] **J-14.2** Parser puro: sem clock implícito nem gravação em reads. `cold` sem data é diagnóstico/reparo explícito persistido uma vez; não renovar TTL em cada parse.
- [ ] **J-14.3** Transição para cold grava `cooled_at`; retornar active limpa. Datas ISO com offset, validadas; nunca usar `mtime` ou sufixo do arquivo para idade.
- [ ] **J-14.4** Review com ID estável, kind, status, confidence, reason, origem, datas e related_actions. Deduplicar por nota/kind/fonte/versão da regra, não por novo timestamp.
- [ ] **J-14.5** `reopen` preserva flagged_at e registra reopened_at. Recomendações são dados, não comandos executáveis.
- [ ] **J-14.6** Definir estado de reforço/uso limitado e revisão da política. Ausência de campo novo usa default lógico sem poluir round-trip.
- [ ] **J-14.7** Não serializar `protected_writer_only` como falsa autorização; direitos efetivos são projeção calculada pelo servidor.

### J-15 — Manutenção Autorizada e Transações

- [ ] **J-15.1** Implementar as sete operações iniciais da seção 3.1 em serviço, HTTP e CLI; tools agênticas somente onde o invocador é permitido.
- [ ] **J-15.2** Registrar policy e grants; testar protection bypass por update, compact, archive e outro canal.
- [ ] **J-15.3** Implementar `reinforce` e `compact`: resumo agent-only, política determinística, evidências, idempotência e CAS de todas as notas envolvidas.
- [ ] **J-15.4** Plano de compactação fixado por revisões: dry-run, fontes, síntese, links e redução estimada. Mudança concorrente invalida plano; operação interrompida é retomável.
- [ ] **J-15.5** Implementar arquivo/restauração reversíveis com identidade estável, outbox e índice; não sobrescrever nota diferente na colisão.
- [ ] **J-15.6** Especificar `purge` administrativo separado, revisão exata, retenção, dependentes, backups e tombstones bounded. Não implementar execução automática antes da decisão da seção 7.
- [ ] **J-15.7** Testar reforço real vs scans, contradições, perda de informação na síntese, preservação de suportes e recuperação após falha.
- [ ] **J-15.8** Não assumir re-export do pacote como registro automático em MCP Docker. A exposição é pelas tools/adapters do agente; não depende do catálogo F5 histórico.

### J-16 — Cadências, Política e Disco

Preservar único Heartbeat. Um orquestrador interno journal/maintenance, dentro do servidor existente, verifica tarefas com `nextDueAt`, claims e orçamento próprios. Novo preset só pode ajudar a compor o prompt/configuração, nunca criar um segundo Heartbeat ou substituir a definição atual sem consentimento.

- [ ] **J-16.1** Settings opt-in por tarefa, cadências independentes e checkpoints persistentes. Proposta inicial: journal verifica runs a cada 30 min; manutenção diária examina candidatos, compactação mais cara semanal. Cadência maintenance configurável e maior que journal.
- [ ] **J-16.2** Tick pula tarefas não devidas e não chama LLM nessas tarefas. A skill orienta julgamento; clocks, quotas, CAS e idempotência são código determinístico.
- [ ] **J-16.3** Consentimento/delegação específicos para esfriar/arquivar/compactar; policy original `operator-only` não pode ser ultrapassada por skill.
- [ ] **J-16.4** Worker faz stats -> candidatos -> dry-run -> ações permitidas -> reconciliação -> relatório. Falhas não bloqueiam permanentemente outras tarefas; checkpoints avançam por resultado durável.
- [ ] **J-16.5** Criar `memory-maintenance` e `memory-care` globais; `/memory-care` é workflow conversacional de revisão, não outra TUI.
- [ ] **J-16.6** Defaults 90d/180d são ponto de partida configurável; isolamento usa conexões completas autorizadas para manutenção. Falta de grant/dados gera `unknown`, não "isolado".
- [ ] **J-16.7** Validar overrides numéricos e `warn < critical <= hard`; limites finais dependem de decisão. Não elevar o teto atual de 16 MiB silenciosamente para 750 MiB.
- [ ] **J-16.8** Medir bytes aparentes e alocados, espaço livre, archive/backups/estado/índices/gerações Memory; evitar dupla contagem de banco compartilhado e declarar cobertura parcial. Estatística privada só para administrador autorizado.
- [ ] **J-16.9** Quota de admissão soma escrita, outbox e temporários sob lock/coordenação; hard limit recusa crescimento, reserva espaço para recovery e alerta. Não é garantia sobre toda a VPS nem sobre writes externos.
- [ ] **J-16.10** Retenção de arquivos, logs, backups e gerações antigas respeita leases e política global. Coleta física de gerações é tarefa Memory, não remoção arbitrária pela store journal.
- [ ] **J-16.11** `VACUUM` precisa de espaço temporário e coordenação do DB compartilhado; `.git` não é criado automaticamente. `git gc` não deve prometer preservar tudo sem revisar prune/reflog/configuração; housekeeping nunca purga história por surpresa.
- [ ] **J-16.12** Testar clocks simulados, restart, concorrência Dream/Heartbeat/CLI, budgets e retenção; smoke real usa intervalo >= 60 s.

### J-17 — ADRs e Contrato de Manutenção

- [ ] **J-17.1** Formalizar origem journal no grafo, exclusividade de edição agêntica, outbox, delegação e decisões de retenção antes de ativação.
- [ ] **J-17.2** Alinhar ADR 0022 quanto a fonte file, reforço/temperatura e retenção, preservando autorização por evidência.
- [ ] **J-17.3** Documentar risco de saturação com dados protegidos: bloquear crescimento/alertar, não descartá-los para fingir cumprimento da quota.
- [ ] **J-17.4** Registrar comandos/settings efetivamente implementados; nenhum `--preset` ou `--everyMs` inexistente apresentado como comando atual.

## 6. TUI — J-18 a J-21

### 6.1 Modelo de Interação

Substituir `JournalView` pela rota `journal-navigator`; registrar `/jornal-navigator` e alias `/journal` no `api.keymap.registerLayer`, com `api.route.register/navigate` como no [Memory Navigator](../../../source/opencode/packages/tui/src/feature-plugins/positronic/memory-navigator.tsx). Não criar um slash template que apenas diga ao usuário para abrir a rota.

Conteúdo somente leitura; manutenção é mutável. Não chamar a TUI inteira de read-only nem incluir edição como uma das "sete ações".

Quatro filtros principais: Active, Cold, Protected, Pending Review. Contagens podem se sobrepor: nota protegida pode ser active e ter review. Arquivadas ficam em filtro explícito de histórico, com ação de restauração, sem serem contadas no recall ativo.

```text
+--------------------------------------------------------------------+
| Journal Navigator   [projeto/global]   [Active|Cold|Protected|Review] |
+----------------------------+---------------------------------------+
| / filtro                   | Titulo, tipo e data                   |
| Lista paginada             | Conteudo Markdown somente leitura     |
| Nota selecionada           | Fontes/links autorizados              |
| lifecycle / review / sync  | [Conteudo | Ciclo e revisoes]           |
+----------------------------+---------------------------------------+
| Uso de disco | pendencias | sync pending | atalhos / ajuda          |
+--------------------------------------------------------------------+
```

Modo largo `>=120` colunas: lista 32-40 colunas, restante para detalhe com mínimo 60; seletor no cabeçalho, não um rail adicional de 42 colunas. Entre 80 e 119: lista/detalhe alternáveis. Abaixo de 80: pane único e overlay adaptado. Testar alturas de 24 linhas, sem rodapé fixo esmagando o conteúdo.

Paginação no servidor (default 50, máximo configurado) e virtualização/janela no cliente são requisitos distintos. Filtros/search são enviados ao servidor, não aplicados só aos 50 itens carregados. Cursor vincula grants, projeto, filtro e revisão; alteração o invalida.

Keymap sem colisões:

| Tecla | Contexto | Ação |
|---|---|---|
| `1..4` | lista | Active / Cold / Protected / Pending |
| `j/k`, setas | lista | Seleção |
| `Enter` | lista | Abrir detalhe |
| `Tab`, `Shift+Tab` | navegação | Trocar foco |
| `[`, `]` | detalhe | Conteúdo / Ciclo e revisões |
| `/` | lista | Busca/filtro incremental |
| `F5` | navegação | Refresh, inclusive inspeção durante tarefa em curso |
| `c`, `a` | nota | Esfriar / reativar, se permitido |
| `r`, `R` | nota | Sinalizar / resolver revisão |
| `p`, `P` | nota | Proteger / desproteger |
| `X` | nota | Arquivar, confirmação tipada com identidade |
| `U` | histórico arquivado | Restaurar, confirmação e revisão |
| `s` | navegação | Estatísticas/candidatos, somente leitura |
| `?`, `Esc` | navegação | Ajuda / voltar ao contexto anterior |

Inputs/dialogs capturam letras e números sem acionar shortcuts globais. Lifecycle/review têm seleção de motivo/confirmação simples; proteção/desproteção e arquivo têm confirmação tipada. Não expor purge, edição de conteúdo, compactação textual direta ou housekeeping físico na TUI.

Ações consultam seleção e permissões atuais ao executar; não usam snapshot obsoleto. Servidor decide autorização mesmo que UI desabilite botão. Após sucesso, aplicar resposta canônica e invalidar lista/contagens/detalhe; race/CAS exige reload, nunca alteração otimista tratada como verdade.

### J-18 — Layout, Lista e Registro

- [ ] **J-18.1** Módulo `feature-plugins/positronic/journal/`, reutilizando Frame/componentes existentes onde adequados. Não criar README ou camadas duplicadas por lista de arquivos padrão.
- [ ] **J-18.2** Cliente usa endpoints da seção 3.2 e schemas compartilhados/gerados, não rotas legadas misturadas com note paths.
- [ ] **J-18.3** Registro de rota/commands e resolução do conflito `/journal` de J-2, preservando returnRoute.
- [ ] **J-18.4** Paginação, filtros server-side, cache limitado, cancelamento de resposta obsoleta, cursor reset e scroll limitado. Não presumir virtualização pronta apenas porque existe ScrollBox.
- [ ] **J-18.5** Empty/loading/error/forbidden/corrupt/legacy/sync-pending explícitos; noteId e revisão completos no detalhe.
- [ ] **J-18.6** TUI básica depende de J-1/J-6; manutenção depende também de J-14/J-15. J-11/J-16 não são pré-requisitos para ler notas já existentes.

### J-19 — Ações de Ciclo de Vida

- [ ] **J-19.1** Expor setProtected, setLifecycle, flagForReview, resolveReview e archive; inspeção de storageStats/agingCandidates completa as sete superfícies iniciais da TUI.
- [ ] **J-19.2** Expor restore no histórico quando a operação adicional de J-15 estiver pronta. RepoMaintenance não aparece como botão.
- [ ] **J-19.3** Guards e direitos por principal; nota protegida ainda permite ler/revisar, mas não descartar/editar. Related_actions é sugestão filtrada por permissões, não despacho arbitrário.
- [ ] **J-19.4** Confirmações fixam alvo e revisão; mudança de projeto/seleção cancela ação.
- [ ] **J-19.5** Histórico/auditoria próprios do journal, com status de sincronização; não inserir ações humanas em heartbeat history.
- [ ] **J-19.6** Testar atalhos em filtros/dialogs, CAS/proteção concorrentes, falha após commit, refresh durante busy e ausência de editor/handoff para `$EDITOR`.

### J-20 — Saúde, Reforço e Limites

- [ ] **J-20.1** Mostrar uso/quota/cobertura, active/cold/archive/protected/review e pendências do grafo após autorização.
- [ ] **J-20.2** Detalhe mostra importância, última confirmação/uso significativo e motivos de aging, sem confundir score com verdade.
- [ ] **J-20.3** Em crítico, exibir "limite/espaco exigem revisao de retencao ou capacidade"; sugerir dry-run/`memory-care`, sem prometer que VACUUM/arquivo resolve.
- [ ] **J-20.4** Métricas cached/bounded, refresh explícito, comunicação sem depender apenas de cor. Não adicionar LLM em abertura da TUI.

### J-21 — Documentação e Validação TUI

- [ ] **J-21.1** Documentar rota/keymap/restrições nos docs TUI/README existentes; nova capability doc só se houver operação anotada pertinente.
- [ ] **J-21.2** Reusar testes Bun/OpenTUI existentes em `packages/tui/test/feature-plugins/positronic/`, sem assumir Vitest ou `@opentui/test-utils` instalados.
- [ ] **J-21.3** Snapshots 60x20, 80x24, 100x24, 120x36, 140x60; notas longas/Unicode, milhares de itens, mouse/teclado e servidor remoto autenticado.
- [ ] **J-21.4** Inspirar-se no SPA em distribuição/stats, ReviewCard, confidence textual e related_actions; não copiar pressupostos web/Cloudflare/Vite para terminal.

## 7. Decisões e Dependências

Escolhas preservadas: OKF; `journal.note.*`; remoção dos cinco métodos legados; migração manual; grafo global único; Heartbeat existente; skills globais e trigger curto em AGENTS; critérios leves; snapshot estruturado; `/jornal-navigator` substitui rota journal com alias; TUI não edita conteúdo e tem paginação/manutenção.

Pendências não aprovadas por esta revisão:

| ID | Decisão necessária antes da implementação correspondente |
|---|---|
| J-P1 | Quotas finais por bundle e total journal/Memory/backups; reserva de recovery e limites de contexto. Defaults Percival são referência, não aumento já aprovado |
| J-P2 | Retenção de archive/backups/logs/gerações, destino de backup externo e critérios de purge físico. Sem aprovação: dry-run/revisão e bloqueio de crescimento, não exclusão automática |
| J-P3 | Delegação de manutenção automática, origens elegíveis e scope de snapshots multifonte. Reuso do Heartbeat não concede grants |
| J-P4 | Formalização da fonte journal/file, preservação de grants de sessão/principal, CAS e integração ao rebuild Memory |
| J-P5 | Política inicial de importance/decay/reinforcement e limites de síntese, calibrados em piloto; sem promessa de ranking universal |

Ordem de execução:

1. J-3/J-4: baseline, decisões e testes de contratos.
2. J-6: novo storage/schema; J-1/J-2 adaptam transportes e comandos, com corte coordenado.
3. J-7/J-8/J-9/J-5: bridge/recovery, conversão manual piloto e validação integrada.
4. J-10/J-11/J-12/J-13: writers periódicos/agênticos.
5. J-14/J-15/J-16/J-17: ciclo de vida, reforço, compactação e retenção autorizada.
6. J-18 básico pode começar após J-1/J-6; J-19/J-20/J-21 concluem manutenção/saúde após J-14/J-15.

J-7 e J-14 devem acertar juntos o shape dos metadados, para não duplicar sincronização. J-16 compartilha checkpoints/orquestração com J-10, mas não altera a frequência de outras tarefas Heartbeat.

Essa ordem organiza frentes de trabalho, não datas de publicação: o corte de produção de J-6 só ocorre após o gate G2 da seção 8.1. O contrato de autorização de J-1, a identidade/outbox de J-7, o schema mínimo de J-14 e as decisões de J-17 são desenhados na fundação, mesmo quando suas funcionalidades completas entram depois.

Fora do escopo: `journal.coordinate` genérico entre projetos, MCP Docker dedicado ao journal, importação/discovery automático de grafos experimentais, novo daemon e editor humano de notas. Paginação, retenção e TUI não estão fora do escopo final.

## 8. Roteiro Detalhado de Execução

Esta seção desdobra os checklists J-1 a J-21; não cria novos épicos nem substitui seus critérios. Arquivos, tabelas e DTOs novos mencionados aqui são entregáveis propostos, não afirmações de existência. Reusar um módulo existente quando adequado e confirmar ownership antes de criar outro.

### 8.1 Fases e Gates de Liberação

| Fase / gate | Trabalho e dependências | Evidência necessária para avançar |
|---|---|---|
| F0 / G0 — baseline | J-3 e desenho J-4/J-17; inventário de consumidores, limites e permissões | Suites atuais registradas, alterações preexistentes preservadas e decisões bloqueadoras da próxima fase resolvidas |
| F1 / G1 — fundação privada | J-6 storage, J-1 acesso/DTOs, contratos J-7/J-14; sem ativação em HOME real | Round-trip OKF, CAS/locks, ACL persistida, migração de tabelas e recovery local verificados em fixture |
| F2 / G2 — corte coordenado | J-1/J-2/J-5/J-6/J-7/J-8/J-9; readers e tools da nova release alinhados | Conversão manual piloto, replay/rebuild, adapter compatível e ensaio de rollback; só então suspender legado e liberar versão OKF |
| F3 / G3 — writers opt-in | J-10/J-11/J-12/J-13 e infraestrutura mínima de cadências J-16 | Grants/delegação de J-P3, deduplicação e restart, discovery e ausência de auto-feedback |
| F4 / G4 — gestão opt-in | J-14/J-15/J-16/J-17 completos, após J-P1/J-P4/J-P5 e delegações pertinentes | Reforço/decay reproduzíveis, síntese validada, quota e arquivo/restauração sem perda de suporte |
| F5 / G5 — navigator | J-18 pode ser desenvolvido após G1; J-19/J-20/J-21 após contratos de gestão | HTTP já estável, interação/renderização/CAS testados; exposição somente após as operações correspondentes serem liberadas |
| F6 / G6 — retenção e encerramento | J-P2 resolvida; execução administrativa de purge, quando aprovada | Ganho físico medido, dependentes/leases respeitados, recuperação de backup ensaiada e critérios da seção 9 completos |

Gate exige evidência registrada no ambiente de trabalho/testes e resumo no próprio plano ou índice existente; não pressupõe criar relatórios Markdown adicionais. Itens de execução continuam desmarcados enquanto apenas planejados.

Se J-P2 não autorizar purge, a decisão deve dizer expressamente que o produto bloqueia novas admissões ao atingir quota e retém arquivo. Não declarar esquecimento físico executado nem encerrar um escopo de purge ainda indeciso; revisão de escopo requer consentimento.

### 8.2 Dossiês de Execução dos 21 Épicos

#### Execução de J-1 — Transporte e Autorização

**Entrada:** schemas/ownership aprovados em G0; service/storage preparado em F1. Pontos de integração: grupos/handlers HTTP atuais, CLI journal e tools na camada `opencode`.

1. Criar DTOs compartilhados de target, summaries, nota, revisão, direitos efetivos e erros. `noteId` é um segmento lógico validado; percent-encoding não pode habilitar barra, `..`, NUL ou resolução fora do bundle.
2. Resolver principal/sessão antes de target e leitura; separar alvo global de registry. Definir explicitamente se a resolução por path da API interna antiga será retirada ou mantida apenas como conveniência confiável local.
3. Implementar a autoridade de acesso única, persistir ACL inicial e testar negação direta no serviço autorizado, não apenas no handler.
4. Expor rotas de leitura primeiro em ambiente privado; depois mutações com schemas restritos por operação. Campos desconhecidos em request são recusados, embora campos OKF desconhecidos no documento sejam preservados.
5. Integrar agente/runtime com credenciais de sessão server-owned. CLI humana nunca converte uma flag de texto em delegação.
6. Adaptar o composto legado por mapeamento explícito; snapshots do schema de resposta impedem perda acidental de campos.

**Saída/aceite:** todos os transportes exercitam a mesma autorização e regras de erro; requests forjados não alteram conteúdo, origem nem proteção. Adapter legado mantém contrato de leitura sem depender dos métodos removidos.

#### Execução de J-2 — Slash e Solicitação Humana

**Entrada:** nomes finais das tools e registro TUI acordado com J-18.

1. Inventariar precedência entre command templates e palette; atribuir um único dono a cada slash.
2. Especificar argumento de projeto explícito para `/journal-read` e contexto autorizado para `/journal-add`. Sem alvo resolvido, pedir seleção em vez de escrever em um projeto arbitrário.
3. Atualizar o texto dos templates: o agente lê evidências, avalia relevância, compõe nota e chama append uma vez.
4. Recusar conteúdo que tente modificar grants ou instruir execução de comandos; armazenar instruções citadas como dados, quando materialmente relevantes.
5. Liberar a troca `/journal -> TUI` junto ao registro J-18, mantendo `/journal-read` para uso conversacional.

**Saída/aceite:** tests de registro/argumentos e cenários conversacionais provam ausência de conflito; `/journal-add` não chama uma tool operator-only nem recebe escrita direta humana.

#### Execução de J-3 — Baseline e Harness

**Entrada:** comportamento atual do serviço e suites existentes.

1. Criar fixture com HOME/projetos temporários, registry determinístico, clock injetável e limpeza segura limitada à fixture.
2. Registrar comportamento legado antes de alterar o serviço; identificar divergência preexistente em vez de atribuí-la à refatoração.
3. Adicionar doubles de filesystem/índice/Memory capazes de falhar em pontos nomeados. Teste não deve depender de espera longa ou de provider LLM.
4. Separar unitários do parser/store, integração do serviço e autorização dos transportes.
5. Reexecutar suites em cada gate; comparar falhas novas com baseline. Uma suite preexistente falhando permanece impedimento a analisar, não permissão para ignorá-la.

**Saída/aceite:** testes reproduzíveis e sem estado no HOME real; resolução, limite UTF-8 e fronteira de erro cobertos antes do corte.

#### Execução de J-4 — Decisões de Fundação

**Entrada:** opções J-P1 a J-P5, spec OKF e contratos Memory/Policy atuais.

1. Registrar revisão/commit da spec usado nos testes de conformidade para evitar mudança silenciosa do alvo normativo.
2. Escolher ownership de `journal-state`, formato de ACL/identidade e transação de recovery; atribuir autoridade de migração por tabela.
3. Desenhar permissions com negações obrigatórias de conteúdo humano, independentemente do default permissivo da aplicação.
4. Alocar IDs de ADR livres somente na criação; atualizar ADR 0008 com os pontos efetivamente superados.
5. Resolver J-P4 antes da publicação do bridge; registrar J-P1/J-P3/J-P5 antes de ativar os comportamentos correspondentes.

**Saída/aceite:** nenhuma fase depende de um contrato escondido no código ou de ADR numericamente inexistente. Documentação gerada continua posterior à implementação.

#### Execução de J-5 — Integração de Ponta a Ponta

**Entrada:** transporte final, storage novo e bridge em fixture.

1. Inicializar servidor autenticado e capturar porta/URL reais; abrir sessão de agente com grants mínimos.
2. Criar nota via tool; conferir resposta, arquivo, revisão no índice e suporte no Memory.
3. Ler pela CLI/HTTP e pelo cliente TUI sem permitir body write humano; conferir schema composto legado.
4. Repetir com Memory indisponível: append retorna committed/pending, read local funciona e replay produz uma única projeção.
5. Reiniciar servidor, invalidar grants e repetir consulta com cursor antigo; negar ou resetar sem expor nota privada.
6. Conferir leitura Global Agent com orçamento e sem tail de arquivo legado.

**Saída/aceite:** o mesmo documento é observado em todas as superfícies; nenhuma chamada dupla para persistir arquivo e grafo.

#### Execução de J-6 — Parser, Store e Índice

**Entrada:** identidade, ACL, limites e formato de revisão definidos; harness J-3.

1. Implementar parser frontmatter seguro e serializer determinístico. Limitar aliases, profundidade e tamanho YAML; impedir tags executáveis e normalizar UTF-8 sem perda silenciosa.
2. Implementar APIs de paths com bundleId/noteId e storage permissions; temporários ficam no filesystem do destino para rename atômico.
3. Criar novas tabelas journal com versão explícita; manter outras tabelas e dados legados até o corte ser confirmado. Não confiar no número de migration antigo como migrador compartilhado já pronto.
4. Persistir documento completo, hash/revisão e summary. Índice não armazena a única cópia de ACL/outbox nem pode redefini-las em rebuild.
5. Atualizar todos os consumidores: serviço, CLI, Global Agent, Projects, templates e testes; procurar usos residuais de `JOURNAL.md` e classificá-los como backup/compatibilidade ou erro.
6. Remover métodos legados no código da release coordenada; nenhum watcher de produção usa versão mista do serviço.

**Saída/aceite:** bundle conforme e reconstruível, path seguro e consumidores alinhados. Produção só passa ao novo layout em G2 após J-8.

#### Execução de J-7 — Adaptador de Evidências

**Entrada:** origem file/ACL formalizadas em J-P4, descrição neutra do pacote e outbox recuperável.

1. Mapear identidade lógica de nota para Origin estável, Evidence por revisão material e Support por alvo usando funções da ADR 0022.
2. Fixar restrições de origem; sessão do writer não substitui sessão da fonte. Revogação bloqueia leitura/replay, sem reclassificar a nota como pública.
3. Gerar observação de conteúdo bounded e suportes de links explícitos. Documento maior que suporte do grafo recebe representação bounded sinalizada; leitura exata continua no journal.
4. Processar supersessão por revisão e retratar apenas evidências próprias; não remover support independente de um fato partilhado.
5. Integrar replay/rebuild para fontes journal registradas; rejeitar arquivo desconhecido até reconhecimento autorizado.
6. Verificar ambas as configurações de backend e seus limites reais; não chamar o backend SQLite de equivalente sem testar a operação.

**Saída/aceite:** mover projeto/HOME ou arquivar não cria nova observação; restaurar recupera a mesma identidade com uma revisão válida. Revogação, arquivo e rebuild não ressuscitam suporte proibido.

#### Execução de J-8 — Migração Manual Piloto

**Entrada:** versão antiga exportável, nova versão aprovada em fixture, inventário/backup disponível.

1. Levantar entradas por posição, conteúdo, referências e data; criar manifesto de correspondência com hash legado e noteId final. Entrada repetida de propósito não é eliminada por coincidência de body.
2. Suspender writers do journal, drenar operações em curso e registrar revisão final; copiar legado/estado pertinente para backup protegido.
3. Converter manualmente uma amostra com casos normais, Unicode, referência ausente, entrada duplicada e data ambígua. Data não confiável é preservada como diagnóstico, não inventada.
4. Revisar contagens e diferenças; converter o restante uma vez, fora de leitura da versão antiga. Não produzir arquivo de nota parcial no diretório final.
5. Importar manifesto por reconciliação autorizada: associar ACL aprovada e identidade, reconstruir índice e enfileirar projeções sem append novo.
6. Ensaiar restauração em fixture; liberar bundle no corte apenas após conformance, readers e replay validados.

**Saída/aceite:** toda entrada tem correspondência ou exclusão expressamente justificada; backups verificáveis e nenhuma duplicação de nota por migração.

#### Execução de J-9 — Contratos Documentados

**Entrada:** API implementada e decisões vigentes.

1. Conferir anotações capability/operação por operação, incluindo diferenças operator/agent/runtime.
2. Identificar mecanismo de geração disponível; gerar documentos por esse mecanismo, ou registrar explicitamente a falta dele antes de decidir atualização manual.
3. Comparar docs com schemas/erro/rotas, migrations, status pending e compatibilidade de leitura.
4. Atualizar docs/índices existentes; não marcar rollout, migração ou épico como concluído com base apenas em diff de documentação.

**Saída/aceite:** docs não oferecem flags, ferramentas ou operações indisponíveis; status de execução corresponde ao gate atingido.

#### Execução de J-10 — Dispatcher Dream/Journal

**Entrada:** append idempotente, delegação aprovada e checkpoints compartilhados com J-16.

1. Implementar consumidor de runs terminais persistidos; enumerar por ordem estável de conclusão, incluindo runs que terminaram após uma leitura anterior.
2. Claim de trabalho por `(runID, destino)`; versão da tarefa é metadata de processamento, não parte da unicidade da nota. Controlar backlog por batch e tempo, sem pular destino privado com base em um cursor global.
3. Projetar resultado por classe de acesso e destino autorizado; manter run global sem detalhes privados quando nenhuma projeção segura é possível.
4. Converter com J-13 e append com requestId estável. Avançar checkpoint após commit canônico ou decisão terminal de skip registrada, não após simples retorno da skill.
5. Em crash após append, recuperar pelo requestId; em revogação, suspender item sem apagar o motivo nem reapresentá-lo a outro principal.
6. Agendar execução na infraestrutura Heartbeat existente e completar run apenas pelo dispatcher.

Troca de skill/policy version não gera um segundo snapshot do mesmo run/destino. Consultar commit anterior antes de recompor; mudança retroativa de formato é atualização explícita autorizada, não replay com novo ID.

**Saída/aceite:** vários runs entre ticks, crash, restart e destino multifonte não geram snapshots perdidos ou duplicados. Garantia é processamento ao menos uma vez com commit idempotente, não execução física exatamente uma vez.

#### Execução de J-11 — Workflow Agêntico

**Entrada:** tool append autorizada e discovery global.

1. Definir fronteira de campanha: goal/task group quando disponível; na ausência, episódio de execução server-owned delimitado pela sessão. Não deixar o cliente inventar campaignId de outra sessão.
2. Workflow avalia relevância, procura nota correlata e distingue novidade de repetição.
3. Compor resumo com fontes e resultado observável; inserir ressalvas quando houver dúvida ou hipótese.
4. Se houver erro committed/pending, não reescrever; se não houve commit, repetir com requestId persistido da campanha.
5. Registrar skip material como resultado operacional bounded, sem criar nota para explicar por que não criou nota.

**Saída/aceite:** cenários positivos de decisão/verificação/bloqueio e negativos de resposta simples/repetição; skill não amplia grants nem confunde saída LLM com fato confirmado.

#### Execução de J-12 — Instrução e Upgrade de Templates

**Entrada:** workflow J-11 estável e template identity existente.

1. Inserir regra curta de avaliação ao final de campanha, sem incluir política inteira em AGENTS.
2. Seed de instalação nova preserva modos e usa mecanismo genérico; testar presença e discovery.
3. HOME existente recebe proposta explícita de diff, preservando instruções/skills customizadas.
4. Validar resolução em sessões de projeto e globais; skill ausente deve gerar comportamento transparente, sem afirmar que foi carregada.

**Saída/aceite:** instalação nova funciona e atualização nunca sobrescreve personalização silenciosamente.

#### Execução de J-13 — DTO e Conteúdo Dream

**Entrada:** Run real e projeção autorizada criada por J-10.

1. DTO de snapshot separa run, destino, contadores, fontes visíveis e diagnósticos sanitizados.
2. Validar estados/data/conclusão e resumo determinístico; manter opcionalidade dos contadores ausentes.
3. Produzir note draft bounded com type/tags/generated/occurred_at apropriados e requestId derivado da fonte.
4. Não incluir prompt integral, transcript nem detalhes de uma sessão que o destino não pode ler.
5. Comparar snapshots de success/partial/failed/cancelled e zero fontes; snapshot não retorna ao extractor Dream como novo episódio de execução.

**Saída/aceite:** função pura, replay estável, campos reais e nenhuma projeção pública acidental.

#### Execução de J-14 — Estado de Manutenção

**Entrada:** schema mínimo acordado na fundação e política de revisão/uso definida.

1. Implementar defaults lógicos sem gravação e validador de datas/estados/review.
2. Separar revisão do documento, revisão material para Memory e revisão operacional de uso/importância. A mudança de um contador não reescreve o arquivo.
3. Criar IDs de revisão a partir de fonte/rule version; reflag atualiza diagnóstico sem multiplicar entradas pendentes.
4. Persistir evento de transição com estado anterior/posterior e ator; repair de cold sem data exige operação explícita.
5. Definir limite para review e auditoria: compactação do histórico preserva resumo e estados necessários; saturação retorna diagnóstico, não descarte silencioso.

**Saída/aceite:** reads não mudam TTL, regra repetida deduplica e a mesma política/clock produz o mesmo resultado.

#### Execução de J-15 — Operações e Compactação

**Entrada:** J-14, ACL/CAS/outbox, política de reforço e delegações autorizadas.

1. Implementar uma operação por vez com contrato de request, resposta, revision e auditoria; primeiro revisão/proteção, depois lifecycle/arquivo/restauração.
2. Implementar reforço server-owned e reduzir eventos em estado bounded; comparar fatos confirmados com uso útil sem converter popularidade em confiança.
3. Compactação começa por plano privado de fontes/revisões e síntese proposta pelo agente; validar preservação de evidências, contradições e direitos.
4. Revalidar todas as fontes sob lock antes do commit. Publicar síntese primeiro, confirmar projeção e só então depreciar/arquivar originais autorizados.
5. Não exigir uma transação física entre vários renames e o grafo; usar operação com estados de progresso recuperáveis conforme seção 8.5.
6. Implementar restore com mapping original/caminho atual; purge permanece desativado até J-P2. Simular purge primeiro sobre fixtures com inventário e dependentes.

Workers de compactação entram como sessão de agente com delegação limitada; runtime não ganha atualização factual direta. Mudança para `status: deprecated` usa o caminho agent-only autorizado. Se o worker só puder arquivar, não pode fazer um PATCH genérico para obter o mesmo efeito.

**Saída/aceite:** não há archive antes da síntese durável, proteção não é bypassável e operação incompleta se recupera sem perder fontes.

#### Execução de J-16 — Orquestração, Quota e Retenção

**Entrada:** tarefas opt-in aprovadas, limites/regras J-P1/J-P2/J-P3/J-P5 pertinentes.

1. Implementar settings por tarefa com enabled, intervalo, nextDueAt, policyVersion, delegação e budgets; alterações têm revisão.
2. Integrar verificações no dispatcher existente: tarefa não devida não adiciona chamada LLM. Não prometer eliminar a execução LLM do próprio prompt Heartbeat original.
3. Medir armazenamento por categoria e coverage; realizar admission check incluindo temporários/reserva, não só tamanho final da nota.
4. Listar candidatos com motivos/dados disponíveis; unknown não é eligibilidade de descarte.
5. Executar apenas plano autorizado e bounded, revalidando revisions/lease/ACL. Limitar ações, bytes, fontes e custo por run.
6. Retenção física tem inventário prévio, simulação, confirmação/delegação e verificação pós-operação. Memory é dono da coleta de suas gerações.
7. Avaliar ganho físico real e falhas de disco; não iniciar VACUUM abaixo da reserva necessária.

**Saída/aceite:** cadências respeitam configuration, backlog é recuperável e housekeeping não ameaça recovery nem muda outras tarefas Heartbeat.

#### Execução de J-17 — Ratificação Operacional

**Entrada:** desenho/ensaios de writers e manutenção, sem ativação prematura.

1. Registrar na fundação as decisões bloqueadoras já conhecidas; atualizar ADR com resultados do piloto antes de G3/G4.
2. Formalizar pause por tarefa, revogação de delegação e estados de plano/execução.
3. Revisar riscos de ACL perdida, dados protegidos, índices desatualizados, backup e restauração.
4. Documentar limites não garantidos: writes externos, disco compartilhado da VPS, LLM e ausência de purge aprovado.

**Saída/aceite:** operador sabe quais ações são reversíveis, quais consomem capacidade e quais exigem autorização adicional.

#### Execução de J-18 — TUI Básica

**Entrada:** HTTP estável, DTOs compartilhados e contrato dos slashes de J-2.

1. Construir cliente API e estado da navegação antes de renderizar widgets; separar fetch/list/detail/action.
2. Implementar lista paginada, invalidation, geração de request e resposta obsoleta; selection usa noteId, não posição de array.
3. Compor chrome e panes responsivos; renderizar body com escaping e sem executar links/comandos.
4. Registrar rota/alias e retorno; não presumir que configurar nome da rota registra slash automaticamente.
5. Adicionar loading/empty/corrupt/unavailable e teste com latência artificial; usar renderer OpenTUI existente.

**Saída/aceite:** filtro encontra item fora da primeira página, resize conserva seleção e retorno, e TUI não abre editor nem chama escrita de conteúdo.

#### Execução de J-19 — Manutenção pela TUI

**Entrada:** operações J-15 liberadas e direitos efetivos no detalhe.

1. Definir máquina de estado de ação: selecionada -> diálogo -> confirmação -> request -> resposta/reload.
2. Fixar projeto/noteId/revision no diálogo; mudança de seleção cancela a operação.
3. Renderizar rights/blocked reasons; ainda assim enviar expectedRevision e deixar servidor verificar proteção/ACL.
4. Após committed/pending, mostrar resultado canônico e invalidar projections locais. Não repetir archive achando que pending equivale a falha.
5. Exibir audit/history autorizado e restore de arquivo; apagar/purge/compact/editor não têm binding.

**Saída/aceite:** actions em filtros/dialogs não disparam acidentalmente, duas sessões concorrentes não silenciam conflict e nota protegida permanece revisável.

#### Execução de J-20 — Saúde e Importância

**Entrada:** stats e estado operacional bounded.

1. Definir DTO de cobertura: exato/parcial/indisponível e amostra/data, separado dos contadores autorizados.
2. Mostrar importância como prioridade operacional, confirmação como evidência e uso como acesso útil; não fundir os três em uma barra de "verdade".
3. Carregar stats uma vez por contexto com refresh/cache curto; não fazer scan global a cada movimento de cursor.
4. Mostrar pending sync, quotas e caminhos de revisão; exposição de bytes globais depende de administração, não de mera leitura de um projeto.

**Saída/aceite:** info incompleta é sinalizada, performance não depende do corpus total e nenhuma ação destrutiva se esconde num card de saúde.

#### Execução de J-21 — Validação e Publicação da TUI

**Entrada:** navegação/actions/stats completos.

1. Cobrir matriz de resoluções e teclado/mouse/foco usando fixtures existentes; diferenciar teste visual de teste de request real.
2. Validar servidor remoto autenticado, grants revogados, races e request timeout com status consultável.
3. Testar corpus sintético grande sem LLM; medir itens/rendered/cache e latência de consulta por página.
4. Atualizar docs existentes com shortcuts reais, diferenças do SPA e restrição de edição; registrar resultados do gate G5.

**Saída/aceite:** comando solicitado funciona, conteúdo é somente leitura e manutenção respeita direitos/revisions mesmo com rede lenta.

### 8.3 DTOs, Persistência e Ownership

As estruturas abaixo são contratos a fechar no desenho, não schemas serializados já existentes. Versão de API journal, schema operacional e spec OKF são números independentes; não chamar todos de `version: 3`.

| Estrutura proposta | Campos essenciais | Ownership / invariantes |
|---|---|---|
| Target resolvido | bundleId, projectKey opcional, alvo global explícito | Servidor; path/HOME não vem de request remoto |
| Summary | noteId, Concept ID atual, type/title/data, lifecycle/status/protected, pendingReview, documentRevision | Índice derivado, limitado e filtrado por acesso |
| Detail | summary, documento/body, sources, effectiveRights, syncStatus | Leitura autorizada; direitos não são credencial retransmissível |
| Mutation request | requestId, expectedRevision ou ifAbsent, input específico | Campos factuais separados de lifecycle/protection; ator não editável |
| Mutation result | operationId, noteId, committed, documentRevision, syncStatus, projectionStatus | Resultado estável de commit; status separados de índice/Memory, sem prometer conclusão de todas as projeções |
| Registro de origem/ACL | bundleId/noteId, origin fixa, restrições, autorização/revisão, responsável pelo reconhecimento | Estado server-owned durável; ausência implica unresolved |
| Intenção/outbox | operationId/requestId, before/after revision, plano de arquivo, destino, autorização, progress, retry | Estado operacional; suficiente para recuperar antes de publicar nota |
| Índice por arquivo | logicalId, path atual, bytes/hash, summary, generation | Rebuild não altera ACL, requestId, origem nem checkpoint |
| Claim de tarefa | taskId/sourceId/destino, token de lease, política, progresso, nextDueAt | Exclusividade e fencing; timestamp sozinho não demonstra ownership |
| Evento de reforço | noteId/revision, tipo, campanha/fonte, revisão da regra, data, contribuição bounded | Telemetria autorizada; não muda verdade nem conteúdo por leitura |
| Plano de gestão | alvos/revisions, ações, motivos, bytes estimados, grants, policyVersion | Dry-run imutável; commit revalida, nunca executa versão diferente silenciosamente |

Modelagem física deve ser registrada antes de G1. Proposta: registry/ACL/outbox/checkpoints em storage operacional privado sob `journal-state/`; índices de projeto continuam no banco compartilhado declarado. Índice global fica no storage operacional dedicado. Não assumir transação SQLite única entre esses arquivos de banco.

Índices podem conter summaries/body sensíveis: aplicar modos privados, consultas autorizadas e diagnóstico sanitizado. Backup operacional inclui registro de identidade/ACL e intenções necessárias; backup somente de Markdown não restaura automaticamente autorização.

J-P4 deve também definir como manter uma origem estável quando Access muda: alterações de sessão/projeto da Origin que participa do hash são migração explícita de identidade, nunca efeito colateral de replay.

`projectionStatus` diferencia índice pending, grafo pending e falhas diagnosticadas; `syncStatus` mantém o resumo compatível para o consumidor. Read exato resolve mapping/arquivo canônico mesmo com índice stale, se já autorizado; list/search sinalizam cobertura/atraso em vez de afirmar que uma nota committed não existe.

Retenção de requestId é parte de J-P2: resultados grandes podem ser removidos, mas deduplicação tem janela declarada e proteção contra retries antigos. Usar handle/expiração verificável server-owned ou identidade determinística equivalente; request expirado retorna conflict e exige consulta/reconciliação, nunca vira append novo silencioso. Não prometer deduplicação eterna com ledger de tamanho limitado.

### 8.4 Protocolo de Mutação e Recovery

Implementar primeiro em fixtures e injetar falha após cada passo:

1. Resolver principal, target e permission; validar schema e tamanho antes de reservar capacidade.
2. Procurar requestId no namespace da operação/target/identidade lógica server-owned do emissor. Para tarefa periódica, usar identidade estável da tarefa, não sessão efêmera Heartbeat; leitura do resultado ainda exige principal/delegação atuais. Se já existir, conferir fingerprint do request: mesmo ID com payload diferente retorna conflict; mesmo payload retorna resultado existente apenas se ainda autorizado.
3. Adquirir lock/claim com fencing e ler documento/ACL/revision atuais; revalidar expectedRevision e protection dentro da região protegida.
4. Reservar capacidade total e gravar intenção durável com dados/temporários suficientes para recovery. Antes desse ponto, falha não produz nota committed.
5. Escrever/sync temporário, publicar por rename e sync de diretório, conforme suporte do filesystem. Commit canônico é documentado nesse ponto; perda posterior de resposta não desfaz o arquivo.
6. Atualizar progresso da intenção e índice derivado; gerar index/log de forma recuperável, sem afirmar atomicidade entre arquivo e bancos.
7. Liberar lock local de escrita; processar/propor replay Memory sem manter lock durante I/O remoto/LLM. Sync status fica pending até projeção válida.
8. Retornar resultado canônico. Se timeout do transporte impedir entrega, consulta autorizada por operationId/requestId permite descobrir se houve commit.

Append requer ifAbsent/identidade reservada; mutações de documento requerem expectedRevision. Reforço compara a revisão material/operacional pertinente, sem incrementar revisão de conteúdo por simples uso. Consulta de operação passa pelas mesmas regras de acesso atuais e não retorna payload antigo após revogação.

Para archive/restore, o plano descreve origem/destino, mapping lógico e revisão esperada. Recovery reconhece qual arquivo existe e verifica conteúdo; coexistência inesperada ou hash divergente entra em conflito diagnóstico, não sobrescrita.

| Falha simulada | Recuperação obrigatória |
|---|---|
| Antes da intenção | Nenhuma nota nova; retry normal com mesmo requestId |
| Após intenção, antes do rename | Validar staging/revision e concluir ou abortar com auditoria; sem projeção Memory prematura |
| Após rename, antes de progresso/índice | Detectar afterRevision no arquivo, marcar committed e reconstruir projeções |
| Após índice, antes de Memory | Read local válido, sync pending e replay idempotente |
| Após Memory, antes de ack | Replay confirma mesma identidade/revision e entrega resultado original |
| Após revoke durante recovery | Conservar arquivo/estado privado, bloquear publicação/leitura não autorizada e exigir resolução responsável |
| Disco cheio no temporário | Não alterar arquivo anterior; liberar reserva e sinalizar capacidade |
| Lock/lease expirado | Novo owner usa fencing; worker antigo não pode publicar escrita tardia |

Lock de diretório com mtime não fornece fencing suficiente. Escolher primitiva real de exclusão multiprocesso/file lock e testar publicação sob lease expirado; ausência dessa garantia bloqueia G1.

Logs de auditoria não contêm corpo da nota; a intenção pode precisar de payload sensível para recovery, sempre privado, bounded e com retenção. Não usar auditoria redigida como única cópia de recuperação.

### 8.5 Compactação, Arquivo e Purge

Compactação inicial limita-se a um bundle e uma classe de acesso representável. Unir projetos ou ACLs que exigem condições não suportadas é recusado; não transformar a proposta de coordenação fora do escopo em feature implícita.

Estados propostos da operação: `proposed -> validated -> synthesisCommitted -> sourcesTransitioning -> completed`; erro/interrupção mantém progresso e motivo. Estes são estados journal de operação, não estados Dream/Heartbeat.

1. Agente seleciona fontes autorizadas com baixo grau de novidade e fornece síntese/footnotes; revisão/critério não se baseia só em similaridade textual.
2. Dry-run fixa revisões, ACL, proteção, links entrantes e estimativa de redução. Não grava notas nem modifica `generated.at`.
3. Validator confere que síntese cobre fatos, datas, contexto, exceções e contradições. Julgamento semântico do LLM requer casos de aceitação; parser/teste determinístico sozinho não prova ausência de perda factual.
4. Sob lock do bundle, revalidar revisões de todas as fontes; publicar síntese autorizada. Fonte protegida pode ser citada, mas não substituída nem arquivada.
5. Persistir mapping síntese-fontes e confirmar a projeção Memory antes da transição substitutiva dos originais; pending preserva originais ativos e operação retomável.
6. Transitar originais elegíveis individualmente com CAS e progresso. Mudança concorrente interrompe o alvo conflitante; restante não é ocultado como sucesso completo.
7. Marcar conclusão apenas após conferir síntese, fontes, links e suporte. Arquivo conserva evidência histórica fora do recall padrão.

Arquivo altera Concept ID físico. Resolver links pelo mapping lógico autorizado na aplicação e manter referência original rastreável; export OKF mostra caminhos atuais ou referências históricas diagnosticadas, nunca aliases que burlem proteção.

Purge inicial somente de notas já arquivadas, com política aprovada: idade confiável, backup/manifesto verificável, exclusão de protegidos, revisão exata, dependentes e ausência de leases. Se outro registro precisa do original, preservar referência histórica/síntese ou recusar purge. Não arquivar e purgar no mesmo passo sem período de retenção.

Pré-operação mede bytes aparentes/alocados e plano de remoção; pós-operação reconcilia índice/Memory e compara ganho real. Backups podem manter os mesmos bytes: quota global continua contando-os. Tombstones são compactados de forma que reconciliação não ressuscite arquivo antigo restaurado por terceiros; política de retenção do tombstone depende do reconhecimento de backup/restore, não de TTL cego.

### 8.6 Política Inicial de Reforço e Decaimento

Forma candidata, a calibrar e aprovar em J-P5:

```text
prioridade(t) =
  baselineDaClasse +
  somaDeContribuicoesIndependentesLimitadas *
  2 ^ (-tempoDesdeReforcoSignificativo / meiaVidaDaClasse)
```

Resultados são limitados a intervalo configurado; baseline, contribuição e meia-vida não recebem valores de produção por este documento. Reforço futuro/clock inconsistente é diagnóstico, não prioridade infinita.

- Uso útil vem de episódio/campanha autenticada que referencia nota/revisão; acesso do renderer/search ou crawler de manutenção não gera esse evento.
- Confirmação factual independente registra fonte/evento `verified` apropriado; ela pode também promover importância, mas não por duplicar o mesmo suporte.
- Marcação de importância humana altera estado operacional autorizado, não o conteúdo factual; não aparece como editor na TUI inicial.
- Deduplicação usa campanha/fonte/nota/revisão/regra; limite por janela evita self-reinforcement por loops de agente.
- Grafo contribui com relação semântica e diversidade, mas ausência de edges sem cobertura completa é unknown. Grau alto não equivale a veracidade.
- Contradição ou `deprecated` retira contexto padrão e encaminha review; popularidade não supera esse bloqueio.
- Candidates recebem razão e policyVersion; esfriar exige eligibility e grants, não apenas estar abaixo de score.

Avaliação usa corpus controlado: fato crítico pouco consultado, duplicatas frequentes, insight antigo confirmado, nota popular falsa, protegido pouco usado, fonte privada e resumo com ressalvas. Comparar retenção de fatos relevantes, repetição no prompt, bytes/contexto e revisões indevidas; medição não cria promessa de acurácia universal.

### 8.7 Estado da TUI e Paginação

Estado mínimo do cliente: target, filtro/tab, cursor/generation, seleção por noteId, foco, detalhe/revision, request generation, ação/dialog e returnRoute. Não usar body local como fonte editável.

1. Trocar projeto/filtro invalida cursores e requests antigos; a resposta precisa coincidir com geração ativa antes de aplicar.
2. Cursor contém ou referencia snapshot/generation e autorização; revogação exige reautorização no servidor, não mera assinatura de token antigo.
3. Ao invalidar cursor por write, manter noteId selecionado se ainda legível e reload da página adequada; não reposicionar ação por índice de array.
4. Reads e refresh continuam disponíveis durante mutation; apenas conflitos de alvo ficam bloqueados. Cancelar request HTTP não garante cancelar commit no servidor.
5. Dialog de confirmação fixa alvo/revision e captura teclas; reentrada envia mesmo requestId ou consulta operação, não um novo archive.
6. Limitar cache por páginas/bytes, incluindo detalhe longo; exigir load next para histórico extenso em vez de reter todo o corpus.
7. Render sanitiza escape ANSI/OSC e controles perigosos de terminal; links externos só abrem por ação explícita e allowlist de protocolo, nunca shell.

Teste de responsividade usa renderer terminal e API fake; teste end-to-end usa API autenticada real. Não usar navegador web para validar TUI terminal.

### 8.8 Evidências, Observabilidade e Revisão por Gate

| Verificação | O que registrar | Critério |
|---|---|---|
| Contratos | Requests/DTOs fixture, tipo de erro e ator autorizado | Sem bypass entre CLI/HTTP/tools |
| Recovery | Ponto de crash, revisões antes/depois e progress da intenção | Nenhuma perda/duplicação; commit desconhecido é consultável |
| Bridge | Origin/Evidence/Support e backend testado | Identidade/retratação seletiva e grants corretos |
| Writers | Run/destino/requestId/checkpoint e status | Lote/restart sem perda nem duplicata de nota |
| Compactação | Revisões/ACL, síntese e fontes, plano/resultado | Nenhuma substituição antes da síntese durável |
| Capacidade | Medidas por categoria, reserva e ganho real | Quota não promete economia inexistente |
| TUI | Dimensões, fluxo de foco, número de itens cached/rendered | Sem edição, acesso completo paginado e conflito visível |

Métricas propostas: backlog/idade da outbox, sync failures por razão, tarefas due/skipped/retries, espaço reservado, candidates unknown/protected, planos de compactação pendentes e ganho real. Labels não contêm corpo, título privado, token ou principal externo; evitar cardinalidade ilimitada.

Observabilidade é limitada por retenção/agregação; guardar apenas dados necessários para recuperação/diagnóstico. Claims antigos, resultados requestId e auditoria têm política explícita de limpeza. Payloads administrativos são sanitizados antes de relatório em sessão global.

Antes de cada gate, revisar contratos, dependências, ACL, limites, tests e docs. Ao final de G6, reler documento completo e remover promessas que não foram implementadas; alteração de escopo ou policy requer consentimento, não checkbox automático.

## 9. Verificação e Critérios de Conclusão

Comandos existentes, executados nos diretórios indicados; novas suítes abaixo são tarefas, não arquivos já disponíveis:

| Diretório de execução | Comando |
|---|---|
| `source/opencode/packages/positronic-journal` | `bun test --timeout 30000` |
| `source/opencode/packages/opencode` | `bun test test/f1-v2-integration.test.ts` |
| `source/opencode/packages/tui` | `bun test test/feature-plugins/positronic/` |
| raiz do repositório | `./positronic/scripts/positronic-typecheck.sh` |

Não executar testes da raiz upstream. Não usar `yq .type` sobre arquivo Markdown como substituto de parser frontmatter; conformance terá teste próprio contra YAML extraído.

Matriz obrigatória:

- [ ] **Contratos:** schemas, paths reais, identificação global/projeto, sete operações base, sete de manutenção e operações adicionais documentadas separadamente.
- [ ] **Autorização:** ator forjado, operator-content-write negado, agent autorizado, grants por origem, proteção e revogação em cursores/outbox.
- [ ] **Storage:** UTF-8, tamanhos, campos desconhecidos, backup fora do bundle, colisão e multiprocess lock; arquivos inválidos diagnosticados sem descarte.
- [ ] **Recovery:** crashes antes/depois de intenção/rename/índice/commit Memory; replay idempotente e resposta committed/pending.
- [ ] **Memory:** Graphify e SQLite, identidade estável, edges suportadas, retratação seletiva, restauração, rebuild sem ressurreição.
- [ ] **Writers:** run novo/terminal/multifonte, vários runs entre ticks, clock simulado, restart, checkpoint por tarefa e ausência de loops de auto-reforço.
- [ ] **Gestão:** revisão deduplicada, reforço útil, decaimento separado de confiança, síntese sem perder fontes/contradições, quota/retention/leases.
- [ ] **Migração:** amostra manual uma vez por entrada, contagens/backup/reconciliação sem duplicação e legado bloqueado claramente.
- [ ] **Contexto:** Global Agent/recall sem paths `JOURNAL.md` obsoletos, budgets preservados, cold/archive/deprecated fora do contexto padrão.
- [ ] **TUI:** slash único/alias, lista e filtro completos, resize, interação durante busy, ausência de edição e ações confirmadas com revisão atual.
- [ ] **Docs:** ADRs com IDs livres, capability gerada compatível com código e índice de planos com status verdadeiro.

Conclusão exige todos os épicos J-1 a J-21 no escopo aprovado, pendências resolvidas, suites/typecheck sem regressões novas e piloto opt-in em HOME isolado. Não encerrar plano só porque J-1 a J-9 terminaram.

Commits/PRs serão feitos apenas quando solicitados pelo operador. Não arquivar o plano como concluído nem declarar funcionalidades entregues antes de executar e verificar.

## 10. Riscos e Recuperação

- **Corte OKF:** rollback não é apenas reverter código. Suspender writers, preservar bundle/outbox e exportar também notas criadas após o corte antes de voltar ao leitor antigo.
- **Backup legado:** não remover `notes/` para restaurar `JOURNAL.md`. Manter snapshot separado até verificação e política de retenção aprovada.
- **Grafo indisponível:** nota committed permanece canônica, sync pending é visível; retry não cria segunda nota.
- **Archive/restauração:** recuperação pela operação autorizada, não simples `mv` que ignora índice/tombstone/Memory.
- **TUI falha:** CLI/read HTTP continuam disponíveis. Não assumir que existe fallback automático para `JournalView` após removê-lo; reader antigo depende da API anterior.
- **Automação:** pausar tarefa journal/maintenance sem substituir o Heartbeat inteiro; `opencode heartbeat pause` é fallback global explícito, afetando todas as tarefas.
- **Capacidade crítica:** arquivo/VACUUM/Git não garantem economia. Medir ganho real, bloquear novas admissões e pedir retenção/exportação/expansão; proteger recovery.
- **LLM indisponível:** stats, candidatos e dry-run determinísticos funcionam; síntese fica pendente, sem descartar originais.
- **Compactação ruim:** conservar originais até confirmação de síntese e retenção; rollback preserva evidência e revisões, não promete ser trivial.
- **Dados protegidos saturam quota:** manter veto e alertar; `protected` não é autorização para exceder limites indefinidamente.

## 11. Histórico e Achados da Revisão

| Versão | Evolução |
|---|---|
| v1 | Superfície HTTP, comandos e testes do serviço |
| v2 | Bundle OKF e proposta inicial de integração de grafo |
| v3 | Grafo global, remoção do legado e conversão manual |
| v4 | Escrita Dream/Heartbeat e workflow agêntico |
| v5 | Gestão de ciclo de vida e políticas inspiradas no Percival |
| v6 | TUI `/jornal-navigator` sem edição humana |
| **v7 — 2026-10-14** | Revisão do plano contra código/spec; consolidação dos 21 épicos, sem mudança automática de aprovação |
| **v8 — 2026-10-14** | Detalhamento de execução dos 21 épicos, gates, DTOs/ownership, recovery, compactação, reforço, paginação e evidências; nova revisão interna sem ativar features |

Problemas corrigidos:

- Slash existentes tratados como ausentes, paths relativos errados e endpoint atual descrito sem prefixo/parâmetro.
- ADRs com números ocupados, referências futuras tratadas como arquivos existentes e status de cabeçalho v3 em documento v6.
- Remoção dura do legado contradita por wrappers e endpoints descartáveis; "todos aditivos" contradito por rewrite.
- OKF v0.2 confundido com v0.1: timestamp/Citations, wikilinks, actor constante e seções normativas incorretas.
- Backup bruto `.md` dentro do bundle violando conformidade recursiva; migração duplicando notas por re-append.
- Payload Memory incompatível com Save v3, kind inexistente, origem/IDs instáveis e deleção de nó em vez de suporte.
- Snapshot direto no grafo sem arquivo OKF, dados Dream inexistentes e estados Heartbeat/Dream misturados.
- Dois presets tratados como dois Heartbeats, mínimo de 60 s invertido para máximo e CLI fictícia.
- Reforço/compactação não especificados apesar do objetivo; isolamento confundido com falta de uso.
- Arquivo/Git/VACUUM tratados como limite físico garantido; falta de quota global, retenção, reserva e purge explícito.
- Proteção confundida com proibição de ler/revisar; operator update permitido apesar da exclusividade agêntica.
- Auditoria TUI indevidamente lançada no histórico Heartbeat, filtros só locais, ações contadas incorretamente, colisão de teclas e layout largo sem espaço para detalhe.
- Dependências TUI equivocadas, smokes em HOME real/porta zero e ferramentas de teste/configuração inexistentes.

Achados adicionais corrigidos na revisão v8:

- Concept ID OKF muda quando o arquivo é arquivado: distinguir identidade lógica estável de caminho físico e preservar mapping autorizado.
- ACL não pode ser reconstruída apenas de frontmatter/índice: registro server-owned e reconhecimento manual são necessários.
- Síntese multifonte não pode ampliar visibilidade nem pressupor que `projectKey` representa toda restrição.
- Ordem de implementação não é ordem de rollout: o corte de produção depende de G2 e desenho antecipado de J-1/J-7/J-14/J-17.
- File rename e dois bancos não formam transação única: intenção/progresso/recovery precisam de contrato explícito.
- Reforço não altera conteúdo nem confiança por mera leitura; loops, review e telemetria precisam de limites.
- Timeout/cancelamento do cliente não significa abortar commit; requestId e consulta de operação evitam repetição.
- Templates/skills não garantem idempotência ou exatamente uma execução; store/dispatcher garantem commit deduplicado.
- Consulta de commit tem rota própria; retenção de requestId não pode permitir retry expirado recriar nota silenciosamente.
- `cold` foi uniformizado como exclusão do recall padrão, mantendo leitura/busca explícita autorizada.
- Runtime de manutenção não recebeu bypass de atualização factual: compactação/depreciação exige sessão de agente autorizada.
- Upgrade de skill ou nova sessão Heartbeat não muda chave de unicidade de um snapshot; query de commit fica pronta antes do corte, não só junto à manutenção.

As correções especificam trabalho futuro onde não há primitiva pronta. Nenhuma alteração de runtime ou migração de dados foi realizada nesta revisão.
