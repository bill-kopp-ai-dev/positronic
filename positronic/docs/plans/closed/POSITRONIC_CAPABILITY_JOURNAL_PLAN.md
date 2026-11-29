# POSITRONIC_CAPABILITY_JOURNAL_PLAN

- **Status:** arquivado (2026-10-17); 21 épicos J-1..J-21 entregues (v30 + v31); pendências remanescentes consolidadas como **R13** em [POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md](./POSITRONIC_CAPABILITIES_RESIDUAL_PLAN.md#r13-decisões-humanas--autorização-operacional-dos-gates-do-plano-journal-principal). R13.3 tem importação e revisão de integridade local registradas; R13.2/R13.4 foram decididos pela ADR 0030; gate G2 completo permanece aberto.
- **Data:** 2026-10-04 (criação) → 2026-10-17 (última revisão e arquivamento).

> **Nota de arquivamento (2026-10-17):** auditoria cruzada (seções
> 8.1.15..8.1.17) confirma entrega completa dos 21 épicos J-1..J-21
> com 263 testes verdes, 1.488 expectativas, 37 snapshots, e
> 6 ADRs vigentes (0023, 0024, 0025, 0026, 0027, 0028). **G5
> validado em HOME isolado** com renderer OpenTUI e servidor HttpApi
> TCP autenticado por tokens de fixture.
>
> Permanecem explicitamente fora do escopo automatizado (consolidados
> como **R13.1, R13.2, R13.3, R13.4** no plano agregador):
>
> - **R13.1 (gate G2):** a importação local das 117 entradas em
>   `/home/bill/.positronic` ocorreu em 2026-10-15. O relatório registra
>   remoção dos quatro arquivos legados sem backup; falta o aceite G2 completo
>   de replay/Memory e rollback definido no playbook. O gate não está aceito.
> - **R13.2 (J-15.6 purge administrativo):** [ADR 0030](../../decisions/0030-journal-retention-and-purge-policy.md)
>   registra a rejeição de purge físico nesta revisão; continua desativado.
> - **R13.3 (importação/revisão local das 117 entradas):** concluído localmente
>   conforme a [revisão da importação](../../reports/POSITRONIC_JOURNAL_GLOBAL_IMPORT_2026-10-15.md).
>   Ela verifica integridade/conteúdo, sem declarar revisão semântica humana
>   individual nem liberar rollout geral.
> - **R13.4 (retenção por classe):** a ADR 0030 fixa retenção indefinida por
>   classe, quotas individuais vigentes e nenhuma quota conjunta Memory. Não
>   altera código nem autoriza coleta.
>
> **Implementação técnica concluída; gates humanos de rollout e retenção seguem
> abertos.** A importação local autorizada de 2026-10-15 alterou
> `/home/bill/.positronic/journals/global` e removeu as quatro fontes legadas
> sem backup, conforme o relatório GLOBAL_IMPORT. O aceite G2 completo não foi
> demonstrado; esta revisão documental não alterou o HOME.
- **Responsáveis:** `@positronic/journal`, `packages/opencode` (HTTP, CLI, tools, autorização, Memory/Dream), `@opencode-ai/tui` e templates globais.
- **Namespace final:** `experimental.positronic.project.journal.note.*`. Os cinco métodos legados do `Journal.Service` serão removidos na entrega OKF; não serão mantidos como wrappers.
- **Comando TUI:** `/journal-navigator` (pedido de execução J-18); rota interna `journal-navigator`, alias `/journal`.
- **ADRs vigentes:** [0008 — Journal](../decisions/0008-journal.md), [0005 — Projetos](../decisions/0005-project-organization.md), [0006 — Permissões](../decisions/0006-permissive-default.md), [0011 — Policy](../decisions/0011-policy-hierarchy.md), [0019 — Heartbeat](../decisions/0019-heartbeat.md), [0020 — Autorização de schedules](../decisions/0020-schedule-run-authorization.md), [0022 — Memória global](../decisions/0022-global-memory-evidence.md), [0023 — Fundação Journal OKF](../decisions/0023-journal-okf-foundation.md), [0024 — Fonte Journal na Memory](../decisions/0024-journal-memory-source.md), [0025 — Handoff Dream e dispatcher Journal no Heartbeat](../decisions/0025-dream-journal-dispatch.md), [0026 — Políticas de manutenção](../decisions/0026-journal-maintenance-policy.md), [0027 — Cadências, delegação e disco](../decisions/0027-journal-cadence-disk.md), [0028 — Contrato operacional de manutenção](../decisions/0028-journal-operational-contract.md), [0030 — Retenção sem purge físico](../decisions/0030-journal-retention-and-purge-policy.md).
- **ADR 0030 aceita:** [retenção Journal sem purge físico](../../decisions/0030-journal-retention-and-purge-policy.md) decide R13.2/R13.4. A ADR 0029 pertence à preservação do exit code CLI.
- **Documento da capability:** [journal.md](../../../../docs/reference/capabilities/journal.md). Documentos gerados descrevem contratos do código; não devem ser editados como se as funcionalidades propostas já existissem.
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
| Compatibilidade | Remoção dos métodos legados; adaptador HTTP composto de leitura preservado temporariamente, com limite explícito de resposta |
| Migração | Manual, com backup e reconciliação; sem conversor automático e sem re-appendar notas já convertidas |
| Limites | Orçamento de contexto separado de orçamento de disco; arquivar não equivale a liberar espaço |
| TUI | Lista paginada no servidor e renderização limitada no cliente; conteúdo somente leitura |

## 1. Baseline Conferido Antes da Execução de G0

Referências de código abaixo são relativas à raiz do repositório, alcançada por `../../../` a partir deste diretório. A tabela registra o baseline anterior à implementação; as entregas de G0/E1/J-1 estão no registro da seção 8.1.1.

| Camada | Implementação atual | Lacuna real |
|---|---|---|
| Serviço | [service.ts](../../../source/opencode/packages/positronic-journal/src/service.ts): `read`, `append`, `header`, `markdown`, `list`; `append` anotado como operator-only | Não há API `note.*`, OKF ou manutenção |
| Storage | `markdown-store.ts` (histórico, removido em J-6), [paths.ts](../../../source/opencode/packages/positronic-journal/src/paths.ts): `JOURNAL.md` em `$POSITRONIC_HOME/journals/<projectKey>/`; índice em `<projectRoot>/.positronic/state.sqlite` | Migração estrutural necessária |
| Limites | ADR 0008: 8 KiB por entrada serializada e 16 MiB por journal, ajustáveis na store | Ainda não há política de retenção/compactação semântica |
| Testes | `paths`, `schema`, `markdown-store`, `index-sqlite`; integração `f1-v2-integration.test.ts` | Falta `service.test.ts` dedicado |
| HTTP | [groups/positronic.ts](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/groups/positronic.ts), [handlers/positronic.ts](../../../source/opencode/packages/opencode/src/server/routes/instance/httpapi/handlers/positronic.ts): `GET /experimental/positronic/journal/:keyOrName` | Composto `header + list`, com `body: ""`; não há CRUD de notas |
| Slash | [command/index.ts](../../../source/opencode/packages/opencode/src/command/index.ts) registra templates `journal.txt` e `journal-add.txt` em `command/template/positronic/` | Existem; adaptar e testar resolução/invocação, não recriar em `.opencode/command/` |
| TUI | [routes.tsx](../../../source/opencode/packages/tui/src/feature-plugins/positronic/routes.tsx): `JournalView` e abertura de `journal` | Preview simples, sem manutenção |
| Contexto | [global-agent/service.ts](../../../source/opencode/packages/positronic-global-agent/src/service.ts) lê até 8 KiB finais de `JOURNAL.md`, de projeto ou global | Consumidor direto precisa migrar; removê-lo do plano quebraria a injeção de contexto |
| Memory | [contracts.ts](../../../source/opencode/packages/opencode/src/positronic/memory/contracts.ts), [access.ts](../../../source/opencode/packages/opencode/src/positronic/memory/access.ts), [evidence.ts](../../../source/opencode/packages/positronic-memory-graphify/src/evidence.ts) | Há upsert manual, retratação/restauração de evidências e gerações; não há a política journal de reforço/aging/compactação |
| Dream ativo | [dream.ts](../../../source/opencode/packages/opencode/src/dream.ts), [global-graph-operations.ts](../../../source/opencode/packages/opencode/src/positronic/memory/global-graph-operations.ts), [global-dream.ts](../../../source/opencode/packages/opencode/src/positronic/memory/global-dream.ts), [navigator.ts](../../../source/opencode/packages/opencode/src/positronic/memory/navigator.ts) | Usa `Operation` interna e `OperationStatus` pública; não materializa os snapshots journal propostos. `Run`/ledgers de `dream-store.ts` e `dream-pipeline.ts` são contratos legados, não a fonte ativa |
| Histórico Dream | `Dream.Service.runs` limita a resposta às últimas 100 operações; registros internos ficam em `memory/operations/`. Resume reutiliza o ID da operação e regrava estado/datas | Histórico público não é fila; é necessário handoff durável por conclusão de tentativa, preservado antes de resume ou futura retenção |
| Heartbeat | [schema.ts](../../../source/opencode/packages/positronic-heartbeat/src/schema.ts), [CLI](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-heartbeat.ts) | Única definição opt-in, mínimo 60 s, aceita dias; CLI usa `--every`, não `--everyMs` nem `--preset` |
| Skills | [positronic-dev.sh](../../scripts/positronic-dev.sh) instala templates ausentes em `$POSITRONIC_HOME/global-skills/<name>/SKILL.md` | Não há necessidade de registrar individualmente cada template; atualizações de arquivos instalados exigem ação explícita |

A ADR 0008 inclui `coordinate` apenas como operação futura e não promete cinco endpoints HTTP específicos. A cobertura HTTP completa passa a ser uma decisão deste plano.

## 2. Referências e Regras OKF

Referências conceituais, sem importação literal nem dependência Python:

- [Spec Google OKF v0.2](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md), conferida nesta revisão.
- [okf-bundle-core/schema.py](/home/bill/Projects/okf-bundle-core/src/okf_bundle_core/schema.py) e [storage.py](/home/bill/Projects/okf-bundle-core/src/okf_bundle_core/storage.py).
- [percival-collective-memory/tools.py](/home/bill/Projects/percival-collective-memory/src/percival_collective_memory/tools.py).
- [SPA ReviewCard](/home/bill/Projects/spa/src/components/kg/ReviewCard.tsx) e [StatsView](/home/bill/Projects/spa/src/components/kg/StatsView.tsx).

Os caminhos absolutos são referências locais conferidas nesta máquina, não dependências portáveis do repositório. A conformidade é definida pela spec; os projetos locais são apenas referências de implementação.

### 2.1 Contrato Canônico

1. Conceito é um arquivo Markdown com frontmatter YAML parseável e `type` não vazio. Tipos e campos desconhecidos devem ser preservados; a taxonomia fechada do core Python não é requisito da spec.
2. Concept ID OKF é o caminho relativo ao bundle sem `.md`: `notes/<noteId>` enquanto ativa, `_archive/YYYYMM/<noteId>` quando arquivada. A identidade lógica journal `(bundleId, noteId)` permanece estável; o estado autorizado guarda o Concept ID original e o caminho atual. O adaptador Memory usa a identidade lógica original, não o caminho físico mutável.
3. `generated.at` representa a última mudança significativa do conteúdo. `timestamp` é legado v0.1, não o campo canônico de v0.2. A data do acontecimento usa extensão `occurred_at`, separada da edição.
4. `generated.by` segue `<producer>/<version>`, `human:<id>` ou `process:<id>`. Não usar a constante `agent:positronic` para todas as origens.
5. `sources` registra proveniência; referências externas não viram tags automaticamente. Citações usam footnotes com chave `sources[].id`, não uma seção obrigatória `# Citations`.
6. Links são Markdown padrão, preferencialmente `/notes/<noteId>.md`. Wikilinks são extensão opcional, não substituem o contrato OKF.
7. `index.md` segue §8, sem frontmatter salvo `okf_version` opcional no índice raiz; `log.md` segue §9, com datas `YYYY-MM-DD`. Conformidade é §11 e versão §12. API nunca entrega esses arquivos brutos se contiverem metadados de notas não autorizadas.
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
| `note.read` | operator, agent, runtime | Nota exata, conteúdo completo dentro do limite, revisão e estado de sincronização; exige acesso a todo o documento, inclusive proveniência embutida |
| `note.append` | agent, runtime | Criar nota; operador solicita ao agente via `/journal-add` |
| `note.update` | agent | Alterar conteúdo com CAS; não altera proteção ou campos de manutenção por bypass |
| `note.delete` | operator, runtime delegado | Nome técnico mantido; efeito de arquivamento reversível, não purge |
| `note.list` | operator, agent, runtime | Página de summaries sem body, filtros e contagens autorizadas |
| `note.search` | operator, agent, runtime | Busca paginada sobre o índice local derivado do bundle; não depende do grafo estar sincronizado e informa atraso de indexação |
| `note.index` | operator, agent, runtime | Markdown sintetizado da projeção autorizada do índice, bounded/paginado, sem escrita oculta |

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

`compact` não concede ao agente acesso direto a `note.delete`. Seu plano fixa grants separados por etapa: síntese/atualização factual pela sessão de agente autorizada e arquivamento pelo executor runtime delegado, com os mesmos guards de proteção/CAS de `note.delete`. Sem delegação de arquivo, publicar síntese não autoriza retirar originais; a operação fica pendente ou conclui apenas o escopo expressamente aprovado.

`protected` veta alteração de conteúdo, esfriamento, compactação substitutiva, arquivamento e purge até desproteção pelo operador. Leitura, inspeção e registro/resolução de revisão continuam permitidos: proteção não torna uma nota invisível nem impede alertar sobre uma contradição. Reforço factual exige evidência e pode ser registrado sem mudar a nota protegida.

### 3.2 Superfície HTTP/CLI

Base proposta `B = /experimental/positronic/journal/:keyOrName`. Em notas de projeto, `keyOrName` resolve pelo registry, nunca como caminho arbitrário. O alvo `global` será explícito e separado da resolução de projetos, com policy global; o serviço atual não o resolve automaticamente.

| Método HTTP / rota proposta | Operação |
|---|---|
| `POST B/requests` | Emitir handle de requestId assinado, com expiração e vínculo ao principal/alvo; não concede permissão de mutação |
| `GET B/notes` | list, `limit`, `cursor`, `text`, `lifecycle`, `protected`, `reviewStatus`, `archive` |
| `GET B/notes/search` | search, mesmos limites e paginação |
| `GET B/notes/:noteId` | read, direitos de manutenção e metadados operacionais autorizados |
| `GET B/notes/:noteId/history` | auditoria do Journal, `limit` até 20, cursor vinculado à geração/autorização |
| `POST B/notes` | append, agent/runtime autenticado |
| `PATCH B/notes/:noteId` | update, agent-only |
| `POST B/notes/:noteId/archive` | delete/arquivar |
| `GET B/index` | index Markdown autorizado, `limit`/`cursor` e continuação explícita |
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

O `GET B` composto atual será preservado temporariamente deprecado como adaptador HTTP de leitura calculado a partir de `note.*`, conforme J-1.3/G2, com schema antigo preservado e teste de compatibilidade. Isso não reintroduz wrappers no `Journal.Service`. Metadados legados necessários ao adaptador devem ser preservados no corte; remoção futura precisa de janela de compatibilidade declarada. Como o schema antigo não tem cursor, o adaptador agrega páginas autorizadas somente até o teto de resposta definido em J-P1; acima dele retorna `409 legacy-response-limit` com orientação para `GET B/notes`, sem truncar silenciosamente nem carregar corpus ilimitado.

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
- `note.read` entrega o documento canônico somente se o principal puder ler também as fontes/links nele expostos. Grant de conteúdo não implica provenance: quando insuficiente, não devolver YAML/body bruto nem prometer redação segura de prosa arbitrária. Summaries e suportes Memory podem ter projeções autorizadas mais restritas.
- `generated.by` e eventos `verified` não são atestados por serem YAML válido. O servidor valida a identidade do produtor/verificador e a fonte do evento; agente não pode fabricar confirmação `human:`. Confirmação humana autenticada pode ser registrada operacionalmente sem edição humana do conteúdo; projeção em `verified` exige operação agêntica autorizada e respeita proteção.
- Dono Linux continua capaz de editar arquivos fora da aplicação. Reconciliação compara o arquivo ao último commit aceito no estado durável; mudança sem intenção autorizada fica divergente, fora das projeções/contexto até reconhecimento explícito. Não aceitar edição externa como atualização factual nem permitir que remover `protected` no YAML desproteja uma nota. O estado conserva a revisão aceita e proteção anterior; recuperação nunca sobrescreve o arquivo divergente silenciosamente.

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

Sincronização pendente não permite servir uma projeção antiga como atual. J-7 deve manter versão desejada monotônica por origem, abrangendo revisão material, ACL e elegibilidade para recall. Antes de aplicar/publicar replay, comparar essa versão com o estado canônico sob CAS/coordenação; evento antigo não substitui revisão nova nem restaura nota arquivada. Recall, busca/traversal Memory e Global Agent verificam autorização e elegibilidade atuais antes de expor suportes journal. Se essa checagem estiver indisponível, omitem a contribuição journal; suportes independentes continuam sujeitos às próprias regras. `cold`/`deprecated` e review de contradição bloqueadora ficam fora do contexto padrão imediatamente, mesmo com grafo pending, mas continuam acessíveis por seleção explícita autorizada. Arquivo/purge/divergência externa bloqueiam a contribuição até a transição apropriada. Cache e geração em rebuild precisam respeitar a mesma barreira.

## 4. Épicos J-1 a J-13

Itens desmarcados são trabalho futuro. Itens concluídos têm evidências no registro de execução da seção 8.1.1. Preservam-se os IDs originais; conteúdo obsoleto de versões anteriores não determina a implementação.

### J-1 — HTTP Final e Autoridade de Acesso

- [x] **J-1.1** Implementar schemas/rotas base da seção 3.2 nos grupos/handlers HTTP atuais, incluindo consulta de operações; manutenção e compactação são conectadas por J-15, sem habilitar stubs como operações entregues.
- [x] **J-1.2** Implementar acesso journal com ator server-owned, policy, resolução de projeto/global e erros tipados.
- [x] **J-1.3** Preservar o composto de leitura deprecado por adaptador HTTP, sem wrapper de serviço legado.
- [x] **J-1.4** Conectar a nova CLI autenticada, tools journal e serialização consistente; não confundir metadata OpenAPI com uma tool invocável.
- [x] **J-1.5** Testar autenticação remota, schemas, ausência de vazamento e CAS.

Conclusão de J-1 é privada/opt-in (`POSITRONIC_JOURNAL_OKF=1`), conforme ADR 0023. A permanência temporária dos métodos v1 durante esta execução não é o contrato final de G2: writers legados recusam bundles novos e sua remoção depende da migração dos demais consumidores.

### J-2 — Comandos Humanos e Conversacionais

- [x] **J-2.1** Adaptar os templates versionados existentes; `/journal-add <texto>` continua solicitação ao agente, projeto via argumento/flag explícito não ambíguo.
- [x] **J-2.2** Reservar `/journal` para alias da TUI quando J-18 entrar; retirar/renomear o template conversacional conflitante para `/journal-read`.
- [x] **J-2.3** Comandos de leitura usam list/search/read e paginação; escrever usa uma única chamada append.
- [x] **J-2.4** Testar precedência entre palette, shim e templates, projeto ativo ausente e argumentos. Template não executa TypeScript/HTTP por si só.

J-2 remove o conflito com a rota TUI `journal` já existente; não antecipa o Navigator de J-18. Os comandos conversacionais usam as tools privadas de J-1 e não fazem fallback para a API legada quando OKF está desativado.

### J-3 — Testes do Serviço

- [x] **J-3.1** Adicionar `service.test.ts` com resolução por nome/key/path, delegação, leitura exata, append e falhas do registry.
- [x] **J-3.2** Cobrir contrato legado antes do corte e adicionar cobertura equivalente de `note.*`, mantendo ambos verificáveis durante o opt-in privado. Remover/adaptar a suíte exclusivamente legada junto à remoção da API em J-6/G2, sem antecipar esse corte.
- [x] **J-3.3** Separar testes unitários da store de testes da autoridade: operator não escreve conteúdo, agent autorizado escreve, ator forjado é recusado.
- [x] **J-3.4** Testar limites em bytes UTF-8, clocks determinísticos e erro/commit parcial declarado.

### J-4 — Decisões e Documentação de Contratos

- [x] **J-4.1** Atualizar ADR 0008 com supersessão parcial de formato/API, não afirmar que uma mudança de decisão é simples implementation note.
- [x] **J-4.2** Registrar fundação na ADR 0023 e rever ADRs 0005/0022 quanto a storage operacional/origem file/policy. J-P4/bridge e manutenção permanecem decisões dos gates correspondentes; nenhum ID futuro foi reservado como se já existisse.
- [x] **J-4.3** Regenerar capabilities por `bun run docs:capabilities` e validar por `bun run docs:capabilities:check` em `source/opencode`, após anotar as operações implementadas.
- [x] **J-4.4** Atualizar o índice de planos somente para status efetivamente iniciado/aprovado, não marcar execução automaticamente.

### J-5 — Integração das Superfícies

- [x] **J-5.1** Fixture isolada com HOME e projeto temporários; não gravar smoke em `~/.positronic` real.
- [x] **J-5.2** Exercitar HTTP com porta efetiva publicada pelo servidor; não usar `localhost:0` como URL de cliente.
- [x] **J-5.3** Verificar escrita pela tool do agente, leitura por HTTP/CLI e adapter composto. Preview `JournalView` validado separadamente com renderer terminal e contrato do adapter; repetir integrado em G2. A leitura completa na nova TUI é verificada em G5, após J-18, sem dependência circular. CLI real faz HTTP autenticado.
- [x] **J-5.4** Validar fingerprints no índice/reconciliação; fingerprint não é campo visível garantido do Markdown.
- [x] **J-5.5 — aceite G2:** suporte/replay Memory em Graphify/SQLite, indisponibilidade real da bridge, provider Global Agent com budget e preview integrado no piloto convertido. Dependem de J-6/J-7/J-8/J-P4; as validações privadas acima não concluem J-5 nem liberam G2. Cobertura em [`journal-bridge-g2.test.ts`](../../../source/opencode/packages/opencode/test/journal-bridge-g2.test.ts) (5/5) — bridge replay/indisponibilidade/provider Global Agent com budget e preview integrado. Commit [`73173f933`](../../../source/opencode/) e bump [`895dcbcbe`](file:///home/bill/Projects/alternative-positronic).

### J-6 — Bundle OKF e Corte do Legado

- [x] **J-6.1** Formalizar layout, ownership, limite de nota/bundle e serialização YAML determinística.
- [x] **J-6.2** Implementar paths explícitos de bundle/nota/arquivo/índice; não mudar retorno de `journalPathForProject` de arquivo para diretório silenciosamente.
- [x] **J-6.3** Substituir `MarkdownJournalStore` por `BundleJournalStore`, remover os cinco métodos legados e migrar consumidores.
- [x] **J-6.4** Schema journal versionado separadamente de OKF: `type` string não vazia; reconhecer Operator/Agent/DreamSystem/GlobalAgent/AgentVerification/AgentInsight sem rejeitar tipos desconhecidos.
- [x] **J-6.5** Implementar índice por arquivo, revisão/hash completos, remoções e migração apenas das tabelas journal.
- [x] **J-6.6** Atualizar Global Agent: ler summaries/notas autorizadas com budget em vez de tail de `JOURNAL.md`; migrar ponteiros em Projects/templates/CLI. Injetar um provider autorizado da camada servidor por interface neutra; o pacote global-agent não importa `MemoryAccess`/runtime `opencode` nem cria ciclo de dependências.
- [x] **J-6.7** Testar conformidade recursiva, campos desconhecidos, `verified` mapa/lista, Unicode, YAML inseguro, symlink/path traversal, colisões e locks entre processos.
- [x] **J-6.8** Índice raiz pode declarar `okf_version: "0.2"`; links quebrados são diagnósticos, não falha de conformidade.

J-6 está concluído no código privado opt-in. O serviço/store/CLI v1 foram
removidos na versão em preparação; a release anterior continua sendo a ferramenta
de inventário do HOME legado. Isso não libera o corte de produção: G2 depende
de J-7/J-8/J-9/J-P4 e do aceite integrado J-5.5. Nenhum HOME real foi convertido.

### J-7 — Fonte Journal no Grafo Global

- [x] **J-7.1** Descrição pura da fonte no pacote journal; adaptador autorizado no servidor conforme seção 3.4. `JournalSource.describeSource` e `MemoryAccess.journalCommit` são usados pela autoridade Journal somente após ACL do documento e revalidação da revisão.
- [x] **J-7.2** Implementar outbox/recovery/replay e status de sincronização retornado à TUI. `JournalOutbox` é durável, com lease/retry/dead/publication marker; o servidor tenta sincronizar na mutação e recupera pendências periodicamente; read/mutation expõem o status real e list/search locais continuam disponíveis durante atraso do grafo.
- [x] **J-7.3** Arquivar/restaurar retrata/restaura evidências próprias; preservar suportes independentes e supressões em rebuild. Cobertura em [`restore-recovery.test.ts`](../../../source/opencode/packages/positronic-journal/test/restore-recovery.test.ts) (5/5) — archive + restore + retract recovery + ACL revocation. Commit [`eb1cf4fe2`](../../../source/opencode/).
- [x] **J-7.4** Extrair links Markdown em suportes de edges; impedir união de fatos por mero título ou tag. Links são candidatos apenas após resolver nota existente e autorizada; título/tag nunca criam edge.
- [x] **J-7.5** Testar identidade estável entre sessões/processos e distinção de notas iguais em projetos diferentes.
- [x] **J-7.6** Testar Graphify e SQLite explicitamente, incluindo ausência, indisponibilidade, crash, restart, replay fora de ordem, archive/cold durante pending, rebuild concorrente e revogação entre enqueue/replay. Cobertura em [`bridge-adversarial.test.ts`](../../../source/opencode/packages/positronic-journal/test/bridge-adversarial.test.ts) (4/4) — replay out of order, source revoked, cold during pending, concurrent replays. Commit [`eb1cf4fe2`](../../../source/opencode/).
- [x] **J-7.7** Search local permanece disponível com grafo pending; navegação em Memory mostra somente contribuições autorizadas. Graphify e SQLite aplicam a barreira global de publicação antes de query/traversal; busca local continua baseada no bundle.

### J-8 — Conversão Manual e Reconciliação

- [x] **J-8.1 — pause gate e inventário técnico** Inventariar/exportar legado enquanto versão antiga está disponível; suspender writers e preservar backup em `journal-backups/`, fora do bundle. Pause gate operator-only implementado e testado em [`pause-gate.test.ts`](../../../source/opencode/packages/positronic-journal/test/pause-gate.test.ts) (5/5) — commit [`8a9a16243`](../../../source/opencode/). Backup/listing coberto em [`inventory.test.ts`](../../../source/opencode/packages/positronic-journal/test/inventory.test.ts). A conferência de integridade local das 117 entradas está no relatório GLOBAL_IMPORT; não declara revisão semântica humana individual nem libera G2 geral.
- [x] **J-8.2** Converter cada entrada uma vez, preservando acontecimento, autoria como dado de origem, referências e IDs únicos; não inventar verificação.
- [x] **J-8.3** Validar conformance/contagens; liberar formato novo e executar reconciliação autorizada com dry-run e revisão do inventário. Cobertura em [`reconciliation-apply.test.ts`](../../../source/opencode/packages/positronic-journal/test/reconciliation-apply.test.ts) (4/4) — dry-run, apply idempotente, source-hash drift, document hash divergence. Commit [`8a9a16243`](../../../source/opencode/) + `Reconciliation.apply` journal-injectable em [`aa81ad9db`](../../../source/opencode/).
- [x] **J-8.4** Reconciliação em J-7 indexa arquivos existentes e produz projeções idempotentes. Não re-appendar arquivos convertidos nem gerar segunda nota. Cobertura em [`reconciliation-apply.test.ts`](../../../source/opencode/packages/positronic-journal/test/reconciliation-apply.test.ts) — apply idempotente + drift de hashes cobrem a não-reaplicação e a unicidade de projeções. Commit [`8a9a16243`](../../../source/opencode/).
- [x] **J-8.5** Detectar legado não convertido e falhar explicitamente sem sobrescrever; nenhuma migração automática.
- [x] **J-8.6** Registrar playbook no README existente do pacote durante execução, incluindo retorno à versão antiga e preservação das notas pós-corte.

### J-9 — Documentação da Capability Final

- [x] **J-9.1** Atualizar `journal.md` a partir das anotações implementadas de `note.*`, invocadores e erros reais.
- [x] **J-9.2** Documentar OKF, autorização, operações adicionais e consistência pending; só dividir em `journal-note.md` se a convenção do gerador justificar.
- [x] **J-9.3** Atualizar referências consumidoras e índice de planos, sem links fictícios.

### J-10 — Escrita Periódica Relacionada ao Dream

Heartbeat é singleton global e executa com contexto global explícito; não possui um "projeto ativo" herdado do operador. A configuração não será substituída silenciosamente por um preset journal.

Implementação privada concluída em 2026-10-14 (v15). Cada item abaixo é referenciado ao código e à ADR 0025; nenhuma checkbox é declarada concluída sem o caminho conferido.

- [x] **J-10.1** Tarefa `journalize-dream` e skill `journaling-dream-worker`. Tarefa: [`dream-dispatcher.ts`](../../../source/opencode/packages/opencode/src/positronic/journal/dream-dispatcher.ts):21-26 e [`dream-journal.ts`](../../../source/opencode/packages/opencode/src/positronic/journal/dream-journal.ts):29-55; CLI `positronic heartbeat journalize-dream status|enable|pause` em [`positronic-heartbeat.ts`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-heartbeat.ts):101-141; skill em [`global-skills/journaling-dream-worker/SKILL.md`](../../share/templates/global-skills/journaling-dream-worker/SKILL.md). Enabler task é `enable` com `--acknowledge 'JOURNALIZE DREAM'` e `--backfill none|available` obrigatórios; ambos exigem Heartbeat já configurado. Sessoes Heartbeat internas e prompt/cadência do Heartbeat nunca são substituídos.
- [x] **J-10.2** Checkpoints e claim atômico via `HeartbeatTasks.TaskStore` em SQLite privada em `heartbeats/tasks.sqlite`: `claimTask`, `claimJob`, `prepare`, `complete`, `defer`. Lotes limitados em `config.batchSize`/`config.maxDurationMs` (até 100 jobs / 60 s). Ordenação usa sequência de publicação e identidade (`completion.id`), com prioridade para destinos ainda sem `committed/skipped`. Cobertura em [`journal-dream.test.ts`](../../../source/opencode/packages/opencode/test/journal-dream.test.ts) (12/12) — incluindo 105 conclusões entre ticks + restart, recovery pós-morte (reserved/terminal/handoff), ACL privada e ordem por publicação.
- [x] **J-10.3** Estados Dream global aceitos no dispatcher: `success | partial | failed` (vide `dream-dispatcher.ts`:41). Cancelamentos viram `partial` com `errorCode: interrupted` (`global-graph-operations.ts`). Publicação só ocorre após o terminal; `partial` não significa publicação no grafo nem encerramento definitivo da operação (mensagem literal no snapshot — [`dream-snapshot.ts`](../../../source/opencode/packages/positronic-journal/src/dream-snapshot.ts):60-66 e teste em `dream-snapshot.test.ts:30-38`).
- [x] **J-10.4** Handoff durável em `GlobalGraphOperations` (sequência monotônica de `Completion` com `completionID` server-owned). Limites: 16 MiB por conclusão (até 2048 conclusões; 64 MiB de payloads + reservas). Fila cheia recusa novas admissões antes do trabalho (`HeartbeatTasks.LIMITS`). Recovery consulta concluído e ack antes de tentar ação.
- [x] **J-10.5** Snapshot via `note.append`/`noteAppend` com requestId estável derivado de `(completionID, destination)` em `DreamSnapshot.requestKey`. Chamada confirmada via `journal.operation` antes da formatação: commit anterior é recuperado como `committed` e não duplica. Nova tentativa após resume tem nova conclusão server-owned. [`bundle-store.ts`](../../../source/opencode/packages/positronic-journal/src/bundle-store.ts) garante unicidade (coberto em `dream-snapshot.test.ts:30-80`).
- [x] **J-10.6** Projeção por sessão de origem verificada em `dream-dispatcher.ts`:57-67 usando `DreamSnapshot.Projection` autorizada (campos `sourceSessionID`, `projectKey?`, `action`, `state`, `phase`, `processed`, `resumable`, `diagnostic`). Projeções parciais não incluem títulos de outras fontes, totais globais ou erros livres; destino é `none` com `administrative-delete` para `delete` e `no-verified-source` para `sources.length === 0` (operational skip, sem nota). Cobertura em [`journal-dream.test.ts:60`](../../../source/opencode/packages/opencode/test/journal-dream.test.ts#L60) ("preserves destination ACLs, omits private aggregates").
- [x] **J-10.7** Dream continua opt-in; o Heartbeat apenas observa conclusões. Texto literal do prompt Heartbeat em [`global-adapter.ts`](../../../source/opencode/packages/opencode/src/heartbeat/global-adapter.ts):69-72: "The optional journaling-dream-worker task is server managed; do not start Dream or append snapshots on its behalf". Skill explicita o mesmo em [`journaling-dream-worker/SKILL.md`](../../share/templates/global-skills/journaling-dream-worker/SKILL.md).
- [x] **J-10.8** Estados Heartbeat seguem `succeeded|failed|skipped` (vide `RunStatus` em [`positronic-heartbeat/src/schema.ts`](../../../source/opencode/packages/positronic-heartbeat/src/schema.ts)) e são distintos dos estados Dream. Dispatcher é o único que chama `completeRun` (em `global-adapter.ts`:89); a skill não concede controle do Heartbeat (conferido em `journaling-dream-worker/SKILL.md`:24-26).

**Fundamentação adicional:**

- **ADR 0025** ([`0025-dream-journal-dispatch.md`](../decisions/0025-dream-journal-dispatch.md)) formaliza handoff, idempotência, ACL, conflitos e limites.
- **Ativação é opt-in com gate `POSITRONIC_JOURNAL_OKF=1`** ([`bundle-store.ts:180`](../../../source/opencode/packages/positronic-journal/src/bundle-store.ts#L180) e `dream-journal.ts`:97-99). O plano continua proibindo a ativação em HOME real antes do gate G2.
- **Backlog grande trava apenas a tarefa, não o Heartbeat.** Full task backlog inibe nova admissão de operações Dream, mas `pause` preserva prompt/cadência/enabled do Heartbeat.

**Critérios J-10 ainda fora do escopo desta entrega:**

- Snapshots em formato `journaling-dream-worker` consomem LLM? Não: a skill instrui `[Positronic global heartbeat — recurring instruction]`, mas o snapshot é determinístico e limitado (`toDreamSnapshotNote` não chama LLM). Mensagens do prompt Heartbeat já existem, mas a skill não injeta LLM extra por job.
- Auto-feedback Dream↔Journal? Não: snapshots Dream **não viram fonte de Dream automaticamente** (a skill explicitamente proíbe).
- Armazenamento compartilhado cross-HOME / quota global unificada? Fora desta entrega; remete a J-16.

### J-11 — Escrita Agêntica Após Campanhas

- [x] **J-11.1** Criar template global `journaling-workflow` no padrão existente. Ver [`SKILL.md`](../../share/templates/global-skills/journaling-workflow/SKILL.md).
- [x] **J-11.2** Critério leve: três ou mais chamadas úteis disparam avaliação, não escrita obrigatória. Decisão, hipótese revisada, verificação, bloqueio ou handoff material justificam nota; perguntas simples e narração repetitiva não. Ver `evaluateMateriality` em [`campaign-notes.ts`](../../../source/opencode/packages/positronic-journal/src/campaign-notes.ts); o floor de 3 está exposto como `USEFUL_CALL_EVALUATE_FLOOR` e os testes pinam a assimetria (escrita mesmo abaixo do floor quando há outcome material com artefact observável).
- [x] **J-11.3** Descrever resultado, razão/evidência e próxima ação; deduplicar por campanha/resultado. Uma chamada `note.append`, sem upsert manual duplicado. Ver `composeContent`, `composeBody` e `dedupDecision` no mesmo módulo; `requestKey(input)` é determinístico e idempotente por `(sessionID, goalID, outcome, startedAt, finishedAt)`.
- [x] **J-11.4** Preservar fonte/operator text como dado; tipo da nota descreve quem compôs o conteúdo. `verified` só recebe evento de verificação real. Ver `actor` em `Material` (literais `Agent|Operator|GlobalAgent|AgentVerification|AgentInsight`) e os testes que verificam a presença de `JournalEntry:<actor>` no `type` e a recusa de `verified` como tag automática.
- [x] **J-11.5** Testar discovery e tools deterministicamente; comportamento heurístico do LLM exige cenários de aceitação, não um teste fictício "três tools sempre carrega skill". Ver 11 cenários em [`campaign-notes.test.ts`](../../../source/opencode/packages/positronic-journal/test/campaign-notes.test.ts) cobrindo floor, materialidade, dedup, payload limit, schema strict e rejeição de `campaignId` client-inventado.

### J-12 — Instrução Global e Instalação

- [x] **J-12.1** Acrescentar instrução curta no [template AGENTS.md](../../share/templates/identity/AGENTS.md) para avaliar `journaling-workflow` ao final de campanha relevante, antes do encerramento. Regra adicionada na seção "Action and persistence" do template: três chamadas úteis são sinal para avaliar (não obrigação de escrever); nota única de campanha apenas quando o outcome é material e `journal_append` é permitido pela policy vigente; carregar a skill **não** amplia grants.
- [x] **J-12.2** Usar o seed genérico existente: destino `$POSITRONIC_HOME/global-skills/`, diretórios `0700`, arquivos `0600`. Ver [`seed-templates.ts`](../../../source/opencode/packages/positronic-skill-workshop/src/seed-templates.ts): `DIRECTORY_MODE = 0o700`, `FILE_MODE = 0o600`, `seedSkill` cria `${POSITRONIC_HOME}/global-skills/<name>/SKILL.md` aplicando modos via `mkdir({mode})` + `chmod` (e `ensureRoot` no diretório raiz). `seedAll` itera `BUNDLED_SKILLS = ["journaling-workflow", "journaling-dream-worker", "memory-navigation-workflow", "memory-maintenance", "memory-care"]` (5 skills na entrega atual; a lista inicial do plano previa 3 e foi expandida para incluir `memory-maintenance` e `memory-care`).
- [x] **J-12.3** Não sobrescrever skills/AGENTS instalados. Disponibilizar atualização explícita com diff/consentimento; alterar template não atualiza HOME existente sozinho. `seedSkill` retorna `outcome: "skipped"` quando o arquivo já existe (preservando edição local). `upgradeSkill(home, skill, proposed, { confirm })` nunca escreve sem `confirm: true`; `upgradeAll` é proposal-only e devolve `{ identical, absent, results }` para revisão do operador.
- [x] **J-12.4** Validar seed em HOME temporário, preservação de edição local e discovery. Não executar script shell por `bun` como se fosse gerador. 12 cenários determinísticos em [`seed-templates.test.ts`](../../../source/opencode/packages/positronic-skill-workshop/test/seed-templates.test.ts) usando `mkdtemp`/`tmpdir` (HOME isolado por teste): modos 0700/0600, preservação de edição local via `outcome: "skipped"`, rejeição de home relativo + nome inválido, defesa path-traversal em `_testing.assertUnderRoot`, seedAll com 5 skills bundled (atualmente), discovery em HOME vazio e pós-seed, `upgradeDiff` (idêntico vs. adicionado/removido), `upgradeSkill` sem `confirm` (no-write) e com `confirm` (write + 0600), `upgradeAll` no-write. Sem script `bun run` que invoque shell.

### J-13 — Formato do Snapshot Dream

- [x] **J-13.1** Função pura `toDreamSnapshotNote` recebe `DreamSnapshot.Projection` (campos `completionID`, `operationID`, `attempt`, `sourceSessionID`, `projectKey?`, `action`, `state`, `phase`, `createdAt`, `finishedAt`, `processed`, `batches?`, `analysisCalls?`, `result?`, `resumable`, `diagnostic?`). `Parse unknown` recusa payloads com campos extras. Ver [`dream-snapshot.ts`](../../../source/opencode/packages/positronic-journal/src/dream-snapshot.ts) e teste `dream-snapshot.test.ts`.
- [x] **J-13.2** `totalSources` é público (vide `sources.length`), `processed` é binário por destino e `batches`/`analysisCalls` só aparecem para projeções de uma única fonte; outros casos mostram `unavailable for this access class`. Não há placeholders zero.
- [x] **J-13.3** Nota `JournalEntry:DreamSystem`; `generated.by: process:positronic-dream-journal:<sourceSessionID>` (via `principal.id` em `dream-journal.ts`); tags `dream`, `dream:<state>`, `auto:heartbeat`.
- [x] **J-13.4** `occurred_at = projection.finishedAt` (`dream-snapshot.ts:54`). Validador rejeita `finishedAt < createdAt` e datas inválidas (caso `cancelled` lança erro). Snapshot é bounded: `Buffer.byteLength(content.body) > 6000` lança `payload-too-large/dream-snapshot-limit`.
- [x] **J-13.5** Idempotência via `DreamSnapshot.requestKey(completionID, destination)` (`dream-snapshot.ts:39-40`). Default proposto cobre `create|update|recreate` no `Projection`; `delete` produz `none` com skipped operacional em `dream-dispatcher.ts:102-104` (operational skip via `administrative-delete`/`no-verified-source`). Result preservado (`published|no-op|no-sources`). Auto-feedback **não** existe: a skill global o proíbe explicitamente (`journaling-dream-worker/SKILL.md`).

## 5. Gestão de Memória — J-14 a J-17

### 5.1 Referência Percival, Sem Equivalências Falsas

O core oferece `protected`, `lifecycle`, `cooled_at` e `review[]`; temperatura fria é flag, não pasta. O arquivo permanece legível e não desaparece por mudar de temperatura. Defaults de referência: isolamento 90 dias, frio 180 dias, alerta 500 MiB, crítico 750 MiB.

O enum `ReviewKind` da **referência Percival** descrito aqui possui **nove** valores: `isolation_90d`, `isolation_30d_with_summary`, `stale_after_expired`, `status_draft_overdue`, `invalid_output_persistent`, `frontmatter_body_divergence`, `needs_human_forget`, `cold_age_threshold`, `storage_maintenance_due`. Esta enum é conceitual da referência e **não é a enum adotada pelo código**: `ReviewKind` em `packages/positronic-journal/src/maintenance.ts:6-14` traz sete valores determinados pelo produto (`contradiction`, `stale`, `duplicate`, `unsupported`, `low-confidence`, `superseded`, `incomplete`), com `blocksRecall` (linha 158) selecionando os que efetivamente travam a leitura padrão.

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

- [x] **J-14.1** Extensões OKF opcionais `protected`, `lifecycle`, `cooled_at`, `review`, `occurred_at` e metadados estruturados de revisão.
- [x] **J-14.2** Parser puro sem clock/gravação. `cold` sem data permanece diagnóstico explícito (`cold-missing-cooled-at`) e só é reparado com timestamp fornecido.
- [x] **J-14.3** Transição pura exige data ISO válida; cold define `cooled_at` e active o remove. Nenhuma idade deriva de `mtime` ou nome do arquivo.
- [x] **J-14.4** Review validado, com ID determinístico por nota/kind/fonte/rule version, status, confiança, razão, origem, datas e ações como dados. Taxonomia própria separa bloqueios de recall, incluindo contradição; entradas repetidas preservam `flagged_at`.
- [x] **J-14.5** Reopen preserva `flagged_at`, registra `reopened_at` e não executa recomendações.
- [x] **J-14.6** Estado operacional server-owned opcional cobre uso, reforço, importância e policy version, com limites; defaults lógicos não são serializados em leituras. Eventos de transição têm ator, before/after e log bounded com sumário compacto.
- [x] **J-14.7** `protected_writer_only` é rejeitado como metadado; direitos efetivos continuam projeção do servidor.

### J-15 — Manutenção Autorizada e Transações

- [x] **J-15.1** Implementar as sete operações iniciais da seção 3.1 em serviço, HTTP e CLI; tools agênticas somente onde o invocador é permitido. Inclui `repoMaintenance` restrito a diagnóstico e rebuild não destrutivo do índice.
- [x] **J-15.2** Registrar policy e grants; testar protection bypass por update, compact, archive e outro canal. Grants e gates estão registrados; cobertura adversarial em [`protection-bypass.test.ts`](../../../source/opencode/packages/positronic-journal/test/protection-bypass.test.ts) (7/7) — update/archive/cool/compact em notas protegidas, principal forjado, agent com `setProtected`. Commit [`eb1cf4fe2`](../../../source/opencode/).
- [x] **J-15.3** Implementar `reinforce` e `compact`: resumo agent-only, política determinística, evidências, idempotência e CAS de todas as notas envolvidas. O reforço só conta evidências; compactação só considera fonte com idade superior a seis meses e grau zero confirmado.
- [x] **J-15.4** Plano de compactação fixado por revisões: dry-run, fontes, síntese, links e redução estimada. Mudança concorrente invalida plano; operação interrompida é retomável. A síntese registra proveniência das revisões e a publicação precede archive.
- [x] **J-15.5** Implementar arquivo/restauração reversíveis com identidade estável, outbox e índice; não sobrescrever nota diferente na colisão. Retratações pendentes sobrevivem a restart e são reconciliadas antes de republicar fonte.
- [x] **J-15.6** Especificar `purge` administrativo separado, revisão exata, retenção, dependentes, backups e tombstones bounded. Não implementar execução automática antes da decisão da seção 7.
- [x] **J-15.7** Testar reforço real vs scans, contradições, perda de informação na síntese, preservação de suportes e recuperação após falha. Cobertura em [`reinforce-semantic.test.ts`](../../../source/opencode/packages/positronic-journal/test/reinforce-semantic.test.ts) (8/8) — dedupe de reforço, reforço não toca revisões alheias, contradição bloqueia default recall e resolução libera, interrupted restore reabre estado committed, compact em nota inexistente devolve not-found, síntese preserva fatos/datas/links/ponteiros, compact rejeita quando uma source é protegida (`conflict`/`note-protected`) deixando fatos no disco. Commit [`eb1cf4fe2`](../../../source/opencode/) + fix de `setProtected.confirmation` (rodadura 2026-10-15).
- [x] **J-15.8** Não assumir re-export do pacote como registro automático em MCP Docker. A exposição é pelas tools/adapters do agente; não depende do catálogo F5 histórico.

**Execução J-15 (2026-10-15):** `Journal.Service` oferece proteção, lifecycle,
review, reinforcement, restore, estatísticas, aging candidates, compactação e
repoMaintenance. As mutações revalidam grants sob lock e usam revisão/CAS.
`repoMaintenance` é operator-only: informa uso de disco e estado do índice;
somente `rebuild-index` pode ser executado, sem editar notas ou apagar dados.
Purge segue desativado, conforme ADR 0026.

O reinforcement mantém evidências e contador bounded, com deduplicação por
chave; não altera importance nem decay. Compactação é agent-only, exige idade
superior a seis meses e grau zero medido por leitura autorizada completa do
grafo. Grau positivo ou desconhecido não é elegível, pois ainda não há limiar
aprovado. O dry-run fixa as revisões e estima redução; a execução cria síntese
com fontes/proveniência, sincroniza-a com Memory e só então arquiva as fontes.
Cada archive usa revisão/CAS e delegation runtime por fonte. Restore e archive
mantêm a identidade, recusam colisões e usam outbox durável para recuperar
retrações/publicações da bridge Memory.

Typecheck passou em `@positronic/journal` e `packages/opencode`; cobertura
semântica em [`reinforce-semantic.test.ts`](../../../source/opencode/packages/positronic-journal/test/reinforce-semantic.test.ts) (8/8) confirma dedupe de reforço, preservação de revisões alheias, contradição bloqueando default recall e resolução liberando, interrupted restore reabrindo estado committed, compact em nota inexistente devolvendo not-found, síntese preservando fatos/datas/links/ponteiros, e compact rejeitando quando uma source é protegida (`conflict`/`note-protected`) com fatos preservados no disco. Cobertura adversarial de J-15.2 em [`protection-bypass.test.ts`](../../../source/opencode/packages/positronic-journal/test/protection-bypass.test.ts) (7/7). Execução fora de fixtures segue proibida antes do gate G2.

### J-16 — Cadências, Política e Disco

Preservar único Heartbeat. Um orquestrador interno journal/maintenance, dentro do servidor existente, verifica tarefas com `nextDueAt`, claims e orçamento próprios. Novo preset só pode ajudar a compor o prompt/configuração, nunca criar um segundo Heartbeat ou substituir a definição atual sem consentimento.

- [x] **J-16.1** Settings opt-in por tarefa, cadências independentes e checkpoints persistentes. Proposta inicial: journal verifica runs a cada 30 min; manutenção diária examina candidatos, compactação mais cara semanal. Cadência maintenance configurável e maior que journal.
- [x] **J-16.1a** Definir cadência efetiva: tarefas são verificadas no dispatch devido do Heartbeat existente e executam na primeira oportunidade após `nextDueAt`. Se o Heartbeat roda a cada 6 h, uma tarefa de 30 min não roda a cada 30 min. Exibir essa limitação; reduzir `everyMs` exige alteração explícita da definição. Não adicionar timer que invoque a sessão fora do Heartbeat sob o nome de reuso.
- [x] **J-16.2** Tick pula tarefas não devidas e não chama LLM nessas tarefas. A skill orienta julgamento; clocks, quotas, CAS e idempotência são código determinístico.
- [x] **J-16.3** Consentimento/delegação específicos para esfriar/arquivar/compactar; policy original `operator-only` não pode ser ultrapassada por skill.
- [x] **J-16.4** Worker determinístico: inventário autorizado da fonte -> candidatos -> plano durável -> ações permitidas -> reconciliação canônica -> relatório. Falhas não bloqueiam permanentemente outras tarefas; checkpoints avançam por resultado durável.
- [x] **J-16.5** Criar `memory-maintenance` e `memory-care` globais; `/memory-care` é workflow conversacional de revisão, não outra TUI.
- [x] **J-16.6** Defaults 90d/180d são ponto de partida configurável; isolamento usa conexões completas autorizadas para manutenção. Falta de grant/dados gera `unknown`, não "isolado".
- [x] **J-16.7** Validar overrides numéricos e `warn < critical <= hard`; limites finais dependem de decisão. Não elevar o teto atual de 16 MiB silenciosamente para 750 MiB.
- [x] **J-16.8** Medir bytes aparentes e alocados, espaço livre, archive/backups/estado/índices/gerações Memory; evitar dupla contagem de banco compartilhado e declarar cobertura parcial. Estatística privada só para administrador autorizado.
- [x] **J-16.9** Quota de admissão soma escrita, outbox e temporários sob lock/coordenação; hard limit recusa crescimento, reserva espaço para recovery e alerta. Não é garantia sobre toda a VPS nem sobre writes externos.
- [x] **J-16.9a** Quota conjunta journal/Memory exige reserva compartilhada por todos os writers gerenciados, inclusive Dream, rebuild e backups. Até essa integração, declarar separadamente quota journal aplicada e uso Memory observado; uma medição de Memory não impõe hard limit aos seus writers.
- [x] **J-16.10** Retenção `retain-all-until-policy`: arquivos, backups, logs de recuperação, tombstones e gerações antigas respeitam leases e política global. Coleta física de gerações é tarefa Memory, não remoção arbitrária pela store journal.
- [x] **J-16.11** `VACUUM` precisa de espaço temporário e coordenação do DB compartilhado; `.git` não é criado automaticamente. `git gc` não deve prometer preservar tudo sem revisar prune/reflog/configuração; housekeeping nunca purga história por surpresa.
- [x] **J-16.12** Testar clocks simulados, restart, concorrência Dream/Heartbeat/CLI, budgets e retenção; smoke real usa intervalo >= 60 s.

**Entrega privada J-16 — 2026-10-15:** [ADR 0027](../decisions/0027-journal-cadence-disk.md)
e [relatório de execução](./closed/POSITRONIC_JOURNAL_J16_EXECUTION_REPORT.md). Tarefas
novas começam desativadas e sem ações delegadas; execução só na oportunidade
admitida do Heartbeat. Relatórios semanais de compactação ficam `pending-agent`
até síntese/revisão por agente autorizado. A alternativa explícita de J-16.9a
foi implementada: quota Journal aplicada, Memory/SQLite compartilhado observados
com cobertura parcial. J-16.10 preserva arquivos, backups, logs de recuperação,
tombstones e gerações enquanto J-P2 não especifica coleta; não executa purge
nem remove gerações Memory. Nenhuma automação foi habilitada no HOME real.

### J-17 — ADRs e Contrato de Manutenção

- [x] **J-17.1** Formalizar origem journal no grafo, exclusividade de edição agêntica, outbox, delegação e decisões de retenção antes de ativação.
- [x] **J-17.2** Alinhar ADR 0022 quanto a fonte file, reforço/temperatura e retenção, preservando autorização por evidência.
- [x] **J-17.3** Documentar risco de saturação com dados protegidos: bloquear crescimento/alertar, não descartá-los para fingir cumprimento da quota.
- [x] **J-17.4** Registrar comandos/settings efetivamente implementados; nenhum `--preset` ou `--everyMs` inexistente apresentado como comando atual.

**Entrega documental J-17 — 2026-10-15:** [ADR 0028](../decisions/0028-journal-operational-contract.md)
e [contrato operacional](../JOURNAL_MAINTENANCE.md). ADR 0022 alinhada à fonte
`file`, publicação privada, reforço/temperatura e retenção com autorização por
evidência preservada; ADRs 0008/0023/0024 distinguem histórico e implementação
privada atual. O contrato formaliza pause/revogação por tarefa, estados de
plano/execução, comandos/settings conferidos no código e riscos de saturação,
ACL, índice, backup/restore e LLM. Evidência do piloto J-16 foi revisada, sem
reexecução nem aceite semântico/físico adicional. Revisão documental e links
locais conferidos; nenhum runtime ou HOME real alterado. G2/G3/G4/G6 e as
pendências J-15/J-P2 permanecem sujeitos aos seus critérios.

## 6. TUI — J-18 a J-21

### 6.1 Modelo de Interação

Substituir `JournalView` pela rota `journal-navigator`; registrar `/journal-navigator` e alias `/journal` no `api.keymap.registerLayer`, com `api.route.register/navigate` como no [Memory Navigator](../../../source/opencode/packages/tui/src/feature-plugins/positronic/memory-navigator.tsx). Não criar um slash template que apenas diga ao usuário para abrir a rota.

Conteúdo somente leitura; manutenção é mutável. Não chamar a TUI inteira de read-only nem incluir edição como uma das "sete ações".

Quatro filtros principais: Active, Cold, Protected, Pending Review. Contagens podem se sobrepor: nota protegida pode ser active e ter review. Arquivadas ficam em filtro explícito de histórico, com ação de restauração, sem serem contadas no recall ativo.

```text
+--------------------------------------------------------------------+
| Journal Navigator   [projeto/global]   [Active|Cold|Protected|Review] |
+----------------------------+---------------------------------------+
| / filtro                   | Titulo, tipo e data                   |
| Lista paginada             | Conteudo Markdown somente leitura     |
| Nota selecionada           | Fontes/links autorizados              |
| lifecycle / review / sync  | [Conteudo / Ciclo e revisoes]         |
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
| `t` | navegação | Escolher global ou chave/nome de projeto; evita colisão com proteção em `p` |
| `o`, `h/H` | detalhe | Documento OKF; primeira/próxima página da auditoria |
| `?`, `Esc` | navegação | Ajuda / voltar ao contexto anterior |

Inputs/dialogs capturam letras e números sem acionar shortcuts globais. Lifecycle/review têm seleção de motivo/confirmação simples; proteção/desproteção e arquivo têm confirmação tipada. Não expor purge, edição de conteúdo, compactação textual direta ou housekeeping físico na TUI.

Ações consultam seleção e permissões atuais ao executar; não usam snapshot obsoleto. Servidor decide autorização mesmo que UI desabilite botão. Após sucesso, aplicar resposta canônica e invalidar lista/contagens/detalhe; race/CAS exige reload, nunca alteração otimista tratada como verdade.

### J-18 — Layout, Lista e Registro

- [x] **J-18.1** Módulo `feature-plugins/positronic/journal/`, reutilizando Frame/componentes existentes onde adequados. Não criar README ou camadas duplicadas por lista de arquivos padrão.
- [x] **J-18.2** Cliente usa endpoints da seção 3.2 e schemas compartilhados/gerados, não rotas legadas misturadas com note paths.
- [x] **J-18.3** Registro de rota/commands e resolução do conflito `/journal` de J-2, preservando returnRoute.
- [x] **J-18.4** Paginação, filtros server-side, cache limitado, cancelamento de resposta obsoleta, cursor reset e scroll limitado. Não presumir virtualização pronta apenas porque existe ScrollBox.
- [x] **J-18.5** Empty/loading/error/forbidden/corrupt/legacy/sync-pending explícitos; noteId e revisão completos no detalhe.
- [x] **J-18.6** TUI básica depende de J-1/J-6; manutenção depende também de J-14/J-15. J-11/J-16 não são pré-requisitos para ler notas já existentes.

Execução J-18 em 2026-10-15: [evidências, comandos e limites](../reports/POSITRONIC_JOURNAL_J18_EXECUTION_2026-10-15.md). A entrega básica usava apenas GET. J-19–J-21/G5 foram concluídas em fixtures na execução seguinte; o gate operacional G2 em HOME real permanece pendente.

### J-19 — Ações de Ciclo de Vida

- [x] **J-19.1** Expor setProtected, setLifecycle, flagForReview, resolveReview e archive; inspeção de storageStats/agingCandidates completa as sete superfícies iniciais da TUI.
- [x] **J-19.2** Expor restore no histórico quando a operação adicional de J-15 estiver pronta. RepoMaintenance não aparece como botão.
- [x] **J-19.3** Guards e direitos por principal; nota protegida ainda permite ler/revisar, mas não descartar/editar. Related_actions é sugestão filtrada por permissões, não despacho arbitrário.
- [x] **J-19.4** Confirmações fixam alvo e revisão; mudança de projeto/seleção cancela ação.
- [x] **J-19.5** Histórico/auditoria próprios do journal, com status de sincronização; não inserir ações humanas em heartbeat history.
- [x] **J-19.6** Testar atalhos em filtros/dialogs, CAS/proteção concorrentes, falha após commit, refresh durante busy e ausência de editor/handoff para `$EDITOR`.

### J-20 — Saúde, Reforço e Limites

- [x] **J-20.1** Mostrar uso/quota/cobertura, active/cold/archive/protected/review e pendências do grafo após autorização.
- [x] **J-20.2** Detalhe mostra importância, última confirmação/uso significativo e motivos de aging, sem confundir score com verdade.
- [x] **J-20.3** Em crítico, exibir "limite/espaco exigem revisao de retencao ou capacidade"; sugerir dry-run/`memory-care`, sem prometer que VACUUM/arquivo resolve.
- [x] **J-20.4** Métricas cached/bounded, refresh explícito, comunicação sem depender apenas de cor. Não adicionar LLM em abertura da TUI.

### J-21 — Documentação e Validação TUI

- [x] **J-21.1** Documentar rota/keymap/restrições nos docs TUI/README existentes; nova capability doc só se houver operação anotada pertinente.
- [x] **J-21.2** Reusar testes Bun/OpenTUI existentes em `packages/tui/test/feature-plugins/positronic/`, sem assumir Vitest ou `@opentui/test-utils` instalados.
- [x] **J-21.3** Snapshots 60x20, 80x24, 100x24, 120x36, 140x60; notas longas/Unicode, milhares de itens, mouse/teclado e servidor remoto autenticado.
- [x] **J-21.4** Inspirar-se no SPA em distribuição/stats, ReviewCard, confidence textual e related_actions; não copiar pressupostos web/Cloudflare/Vite para terminal.

## 7. Decisões e Dependências

Escolhas preservadas: OKF; `journal.note.*`; remoção dos cinco métodos legados; migração manual; grafo global único; Heartbeat existente; skills globais e trigger curto em AGENTS; critérios leves; snapshot estruturado; `/journal-navigator` substitui rota journal com alias `/journal`; TUI não edita conteúdo e tem paginação/manutenção.

Pendências não aprovadas por esta revisão:

| ID | Decisão necessária para liberar o comportamento correspondente |
|---|---|
| J-P1 | Quotas finais por bundle e total journal/Memory/backups; reserva de recovery e limites de contexto. Defaults Percival são referência, não aumento já aprovado |
| J-P2 | **Decidido pelas ADRs 0026 e 0030:** purge físico rejeitado nesta revisão e retenção indefinida por classe; qualquer proposta futura exige ADR própria, backups, dependências e recuperação definidos |
| J-P3 | Delegação privada implementada nas ADRs 0025/0027: sessões fonte explícitas, snapshots Dream por conclusão/tentativa/destino e manutenção por ação/revisão, sem ampliar grants. Ativação de produção e escopos adicionais dependem dos gates pertinentes |
| J-P5 | **Decidido pela ADR 0026:** reinforce registra contagem/evidências sem alterar importance; importance/decay só será avaliada com casos reais. Compactação é permitida após >6 meses desde a atualização material e considera grau do grafo; grau zero é não importante quando a consulta autorizada tem cobertura completa. Limiar para graus positivos e validação semântica continuam pendentes |

J-P4 foi formalizada na ADR 0024; bridge/replay e barreira de leitura permanecem implementação de J-7, não uma decisão pendente. As demais pendências têm entregas parciais com prazos diferentes: G1 exige limites de nota/admissão/reserva e resposta legada de J-P1, além da janela/expiração de requestId e retenção mínima de recovery de J-P2. G2 exige implementação J-7 e elegibilidade básica do recall; G3 exige J-P3 e retenção/handoff Dream. G4 fecha coordenação das quotas ampliadas de J-P1/J-P5; G6 depende da especificação operacional remanescente de archive/backups/purge em J-P2. Adiar purge não adia a deduplicação nem os limites necessários ao primeiro append.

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

### 8.1 Etapas e Gates de Liberação

E0–E6 são etapas locais deste plano; não redefinem as fases F0–F5 do roadmap do repositório.

| Fase / gate | Trabalho e dependências | Evidência necessária para avançar |
|---|---|---|
| E0 / G0 — baseline | J-3 e desenho J-4/J-17; inventário de consumidores, limites e permissões | Suites atuais registradas, alterações preexistentes preservadas e decisões bloqueadoras da próxima etapa resolvidas |
| E1 / G1 — fundação privada | J-6 storage, J-1 acesso/DTOs, contratos J-7/J-14 e partes iniciais de J-P1/J-P2; sem ativação em HOME real | Round-trip OKF, CAS/locks, ACL persistida, limites/reserva, expiração de requestId, migração de tabelas e recovery local verificados em fixture |
| E2 / G2 — corte coordenado | J-1/J-2/J-5/J-6/J-7/J-8/J-9, J-P4 e elegibilidade básica; readers e tools alinhados | Conversão manual piloto, replay/rebuild ordenado, adapter compatível e ensaio de rollback; só então liberar versão OKF. Cada HOME existente exige suspensão de writers e conversão verificada antes de seu próprio corte |
| E3 / G3 — writers opt-in | J-10/J-11/J-12/J-13 e infraestrutura mínima de cadências J-16 | Grants/delegação de J-P3, handoff antes de resume/retenção Dream, deduplicação e restart, discovery e ausência de auto-feedback |
| E4 / G4 — gestão opt-in | J-14/J-15/J-16/J-17, exceto execução de purge/retenção final de E6, após J-P1/J-P4/J-P5 e delegações pertinentes | Reforço/decay reproduzíveis, síntese validada, quota e arquivo/restauração sem perda de suporte |
| E5 / G5 — navigator | J-18 pode ser desenvolvido após G1; J-19/J-20/J-21 após contratos de gestão | HTTP já estável, interação/renderização/CAS testados; exposição somente após as operações correspondentes serem liberadas |
| E6 / G6 — retenção e encerramento | Fechamento de J-P2 e dos itens de J-15/J-16/J-17 relativos à retenção final; execução administrativa de purge, quando aprovada | Ganho físico medido quando houver remoção, dependentes/leases respeitados, recuperação de backup ensaiada e critérios da seção 9 completos |

Gate exige evidência registrada no ambiente de trabalho/testes e resumo no próprio plano ou índice existente; não pressupõe criar relatórios Markdown adicionais. Itens de execução continuam desmarcados enquanto apenas planejados.

Se J-P2 não autorizar purge, a decisão deve dizer expressamente que o produto bloqueia novas admissões ao atingir quota e retém arquivo. Não declarar esquecimento físico executado nem encerrar um escopo de purge ainda indeciso; revisão de escopo requer consentimento.

### 8.1.1 Registro de Execução — G0/E1 e J-1 (2026-10-14)

Autorização do operador: executar G0/E1 como pré-requisitos e concluir J-1. [ADR 0023](../decisions/0023-journal-okf-foundation.md) registra decisões de ownership, permissões, limites iniciais e janela de requestId; ADR 0008 recebeu supersessão parcial. Spec OKF v0.2 fixada no commit `30d3228e1997f6626a5f160e74d1a8b346cd2d7b`.

**G0:** baseline sem falhas: 47 testes do pacote journal e 17 de integração F1/autenticação HTTP. Alterações documentais preexistentes foram preservadas. O novo baseline dedicado registra resolução por nome/key/path e a perda preexistente de motivos do registry no serviço v1; a nova autoridade conserva a distinção 404/500.

**E1/G1:** fundação privada em `note.ts`, `okf.ts`, `bundle-store.ts` e `note-index.ts`, com schema operacional separado de OKF, ACL/revisão aceita fora do YAML, identificação persistida, tabelas exclusivas do journal e nenhuma conversão automática. Lock por HOME coordena writers/requestId/quota; owner vivo nunca é substituído por idade. Intenção precede publicação com fsync/rename; recovery reconhece commit ou interrupção sem publicar conteúdo antigo. Cancelamento de cliente não libera o lock enquanto a Promise de escrita continua. Revisões e grants são revalidados antes da publicação. Falha de índice mantém commit visível e recuperável.

Decisões iniciais J-P1/J-P2: 8 KiB por documento UTF-8, 512 notas, 100 itens/página, 256 KiB no composto/índice, 16 MiB por bundle/estado, 64 MiB nas raízes journal/estado/backups e reserva mínima de 64 KiB. Admissão inclui temporários e reconstrução do índice. Footprint total do SQLite compartilhado de projeto e Memory ficam fora da cobertura inicial desse hard limit; quota conjunta continua em J-16. Handles HMAC duram 30 dias, são vinculados ao principal/alvo e expirados não recriam notas. Limite de 4096 operações; apenas resultados terminais expirados são coletáveis. Purge/limpeza de backups não foram autorizados nem implementados.

**J-1:** sete operações base, emissão de handle e duas consultas de operação usam schemas fechados e erros públicos sanitizados. `JournalAccess` é a entrada comum dos handlers e tools. HTTP representa o operador do HOME; tokens atuais não são credenciais de agente. Tools derivam sessão/regras do runtime e restringem notas à classe da própria sessão; operador precisa de grants de leitura/proveniência. Sessão inexistente, projeto incompatível e runtime sem delegação falham fechados. Summaries, contagens, datas, cursores e revisões operacionais não revelam notas de outras sessões. Atualização/arquivo respeitam CAS e proteção; divergência externa permanece bloqueada.

O composto deprecado mantém o schema `header + entries` por adaptador HTTP paginado, com erro `legacy-response-limit` e orientação para `GET B/notes`. A CLI `journal note` usa HTTP autenticado, não aceita `invoker` e envia append/update como mensagem de usuário a uma sessão existente no diretório obtido do servidor. `submitted: true` não significa commit de nota. As cinco tools foram registradas nos runtimes V1/V2; não são apenas anotações OpenAPI.

Evidências ficam nas suítes `packages/positronic-journal/test/{service,okf,bundle-store}.test.ts` e `packages/opencode/test/{journal-tools-v2,server/httpapi-positronic-journal,cli/positronic-journal}.test.ts`: publicação, CAS, proteção, quota, duas instâncias/processos, morte real do writer antes/depois do rename, revogação, cancelamento, divergência externa, privacidade, autenticação, CLI real e compatibilidade. O servidor real usa HOME temporário e porta publicada pelo sistema. Typecheck focado dos 13 pacotes e geração do Client foram executados.

**Limite desta entrega:** G2 permanece pendente. Não houve corte de produção, conversão de HOME existente, remoção dos cinco métodos v1, provider de contexto Global Agent, bridge/replay Memory ou endpoints de manutenção. Memory permanece explicitamente `pending`. J-6 foi antecipado somente na fundação necessária a G1/J-1; os itens restantes de J-6/J-7/J-8 e decisões posteriores continuam desmarcados.

**Resultado final da verificação:** 75 testes no pacote journal e 28 no host opencode, todos aprovados; typecheck dos 13 pacotes focados aprovado; `packages/client: bun run generate` concluído sem mudanças geradas; links locais e `git diff --check` dos dois repositórios aprovados. Testes incluem reserva durável entre bundles e cancelamento sem liberação prematura do lock.

### 8.1.2 Registro de Execução — J-2 (2026-10-14)

Autorização do operador: implementar J-2 — Comandos Humanos e Conversacionais. O template `journal.txt` foi substituído por `journal-read.txt`; `/journal` fica exclusivamente com a rota TUI de leitura existente, tanto na palette quanto pelo shim legado. Templates de config/MCP chamados `journal` não disputam esse slash. O registro de `/journal-navigator` e sua experiência completa permanecem em J-18.

Sintaxe de leitura: `/journal-read [--target <nome|key|global>] [--text <busca>] [--limit <1..100>] [--cursor <cursor>]`, ou `--note <noteId>` sem filtros/paginação. Escrita: `/journal-add [--target <nome|key|global> --] <texto>`. Nomes com espaços aceitam aspas; o separador `--` encerra flags e preserva texto multilinha. Paths, flags desconhecidas/duplicadas e combinações ambíguas são recusados antes da execução do agente.

`command/journal.ts` valida argumentos e insere um objeto JSON como dado no template. `SessionPrompt.command` não expande shell `!` nem referências `@arquivo` desses comandos. O texto do operador não pode virar flag, concessão de autoridade ou metadado de verificação. Sem alvo explícito, o template só aceita projeto identificado confiavelmente no contexto da sessão; sem esse contexto solicita seleção, sem escolher arbitrariamente um projeto aberto nem inferir `global`. Os grants e o vínculo da sessão continuam impostos pela autoridade J-1.

O fluxo de leitura instrui `journal_read` com list/search paginado e read exato por seleção, preservando `nextCursor`, revisão e estado pending. O fluxo de escrita avalia evidências, compõe `JournalEntry:Agent`, obtém `journal_request` e chama `journal_append` uma vez; resultado incerto consulta `journal_operation` com o mesmo handle. A CLI `journal note append` envia o mesmo template à sessão autenticada, sem escrita HTTP direta. `submitted` não é commit e Memory pending não é sincronização concluída.

Evidências: `test/command/journal.test.ts` cobre registro/config/MCP, argumentos, ausência de alvo, paginação e preservação de dados; `test/session/prompt.test.ts` exercita o caminho real de command até a requisição ao provider local de teste, sem executar shell ou anexar arquivos implícitos; `test/cli/positronic-journal.test.ts` cobre CLI real, autenticação e handoff ao diretório retornado pelo servidor; `packages/tui/test/feature-plugins/positronic/journal-route.test.tsx` usa renderer/keymap reais para palette e shim. As suites de HTTP/tools J-1 também passaram. O teste de skills tinha expectativa preexistente de título de memória de projeto, embora o template versionado já fosse global; a expectativa foi alinhada ao template atual.

Verificação: 78 testes aprovados no host opencode, com um skip preexistente da projeção V2; 5 testes aprovados na TUI; typecheck dos 13 pacotes focados aprovado. Os cenários com provider local são determinísticos e não demonstram adesão universal de um LLM às instruções. Não houve execução com provider externo, ativação em HOME real, migração de dados nem liberação de G2.

### 8.1.3 Registro de Execução — J-3/J-4 e integração privada J-5 (2026-10-14)

Autorização do operador: executar J-3, J-4 e J-5. Base publicada: superproject `bf0daeb7` e fork `15ba189a`. [Relatório de execução](../reports/POSITRONIC_JOURNAL_J3_J5_2026-10-14.md) registra evidências e pendências.

**J-3:** fixture reutilizável com HOME/projeto próprios, registry real, clock controlado e falha nomeada. `Journal.make` recebe opções confiáveis de composição para clock/opt-in/fault sem mudar defaults. Cinco testes de serviço preservam resolução por nome/key/path e todos os métodos legados, filtros/referências/Markdown exato, erro v1 conhecido, limite completo UTF-8 na fronteira, delegação `note.*`, CAS/arquivo, bloqueio de escrita legada em bundle ativo e recuperação de commit sem duplicação após índice indisponível. Parser/store continuam separados da autoridade HTTP/tools. A cobertura exclusivamente v1 será retirada com a API em J-6/G2; não foi removida antecipadamente.

**J-4:** ADR 0008 explicita os pontos substituídos, ADR 0005 delimita layout/ownership/migração e ADR 0022 mantém `Origin.file` reservado até J-P4/J-7. A fundação já aceita continua na ADR 0023; não foi criada decisão fictícia para o bridge nem aprovada manutenção futura. Índice de ADRs corrige o próximo número livre para 0024. Nove operações OKF já implementadas receberam tags de contrato; geração inclui as sete base e request/operation separadamente, com escrita agent-only, legado interno e Memory pending. `docs:capabilities` e seu guard de drift foram executados pelo comando existente.

**J-5 privado:** provider determinístico local conduz sessão/tools reais contra servidor autenticado em HOME e projeto temporários, com grants Journal mínimos e porta efetivamente publicada. Teste confere arquivo, SHA-256/revisão no índice, HTTP, CLI em subprocesso e composto legado para a mesma nota. Duas sessões produzem duas notas; paginação sobrevive a restart e proveniência revogada bloqueia detalhe/cursor antigo. Teste terminal separado renderiza o preview com o schema do adapter e erro 404 sem conteúdo antigo. Não equivale ao piloto integrado de conversão G2.

**Verificação:** 79 testes journal e 18 host/F1 aprovados; preview/registro Journal TUI: 2 aprovados; typecheck focado: 13 pacotes aprovados. Suíte TUI ampla: 339 aprovados e a mesma falha Schedule registrada na MG6 (`schedule detail shows stale approval and the reauthorization step`), reproduzida isoladamente em arquivos sem mudanças. Não há nova regressão Journal identificada; a suíte ampla não está totalmente verde.

**Pendências de aceite J-5:** bridge/replay Memory nos dois backends e indisponibilidade real (J-7/J-P4), provider Global Agent com budget (J-6), preview integrado no piloto convertido (J-8/G2). Memory continua `pending`, sem simulação de sincronização entregue. Não foram antecipados esses épicos nem alterado o HOME real. G2 e o plano completo permanecem abertos.

### 8.1.4 Registro de Execução — J-6 (2026-10-14)

Autorização do operador: executar J-6 — Bundle OKF e Corte do Legado.
A ADR 0023 foi atualizada dentro dessa autorização; a referência normativa
continua sendo OKF v0.2 no commit já fixado, relida nesta execução.

**Código em preparação para G2:** BundleJournalStore é a única store; removidos
MarkdownJournalStore, índice/schema v1, cinco métodos do serviço e comandos CLI
locais. O adapter HTTP preserva somente o composto autorizado; disabled/legado
não fazem fallback. CLI usa `journal note ...`, com escrita solicitada à sessão.
O localizador `journalPathForProject` mantém o retorno antigo apenas para
inventário; APIs explícitas distinguem bundle/nota/archive/índices. Projects
expõe journalBundlePath; templates/contexto não anunciam JOURNAL.md como destino.

**Formato e índice:** YAML seguro e determinístico, campos/tipos desconhecidos e
verified mapa/lista preservados. Tipos JournalEntry conhecidos não fecham a
taxonomia. UTF-8 inválido/surrogates isolados são recusados sem reparo silencioso.
A inspeção read-only verifica recursivamente conceitos, arquivos, index/log e
symlinks; links quebrados são diagnósticos. Índice raiz derivado declara 0.2,
com listagem bounded ou links para diretórios em corpus maior. API/state v1,
OKF 0.2 e projeção SQLite v2 são versões independentes. A migração do índice
adiciona documento completo e Concept ID usando ledger próprio, sem alterar
user_version, outras tabelas ou descartar legado. Rebuild sob lock usa revisões
aceitas; divergência externa continua sem autorização e sinaliza index pending.
IDs de bundle aceitam todo o alfabeto base64url de projectKey, inclusive prefixo
`-`/`_`; identidade de nota continua validada separadamente.

**Contexto e consumidores:** Global Agent recebe interface neutra per-call do
host. V1/V2 passam sessão/regras reais; V2 usa loadTurn para nunca compartilhar
um snapshot de journal sem ator. HTTP de identidade passa operador autenticado.
List/read reautorizam, retiram cold/archive/deprecated e aplicam budget; limite
de 8 KiB inclui escape XML e não corta codepoints/entities. Sem provider, nenhum
arquivo de journal é lido. Projects deixa entryCount ausente sem projeção
autorizada, em vez de contar NDJSON obsoleto. Client e SDK legado foram regenerados pelos comandos
oficiais; contratos gerados não foram editados à mão. O SDK também passa a refletir
as rotas Journal J-1 e Memory admin/archive já presentes no servidor. Proteção de file tools
cobre journals, journal-state e journal-backups; templates versionados foram
alinhados, sem sobrescrever templates instalados no HOME.

**Verificação:** 45 testes Journal, 125 Projects, 13 Global Agent e 11 TUI
(preview Journal e cards Projects) aprovados. Host: 13 HTTP/tools/CLI/integração
e 19 serviço/contexto/CLI aprovados (dois casos CLI em comum); prompt/contexto:
63 aprovados, 1 skip preexistente. Typecheck dos 13 pacotes aprovado. Client
generate e docs:capabilities/check aprovados; SDK legado regenerado e compilado.
Typecheck e teste do SDK legado aprovados (1 teste). `git diff --check`
aprovado nos dois repositórios. Bun disponível: 1.4.2 (projeto declara 1.3.14). Suites cobrem
conformidade/Unicode/links/archives, migração e reconstrução de índice com tabelas
compartilhadas intactas, CAS/locks multiprocess/crash/quota, colisão entre intenção
e publicação, contexto por grants/sessão/target e budget, HTTP/CLI reais sem
fallback e preview terminal. Não há script check:arch neste checkout.

**Fronteira:** G2 segue pendente, Memory segue pending. Nenhuma conversão,
automação, purge, commit/push ou modificação do HOME real foi executada. J-5.5
continua aberto para bridge e piloto convertido; o provider de contexto exigido
por J-6 agora está implementado e testado isoladamente.

### 8.1.5 Registro de Execução — J-7/J-8/J-9 (2026-10-14)

Autorização do operador: avançar J-7, J-8 e J-9 conforme o plano. A [ADR
0024](../decisions/0024-journal-memory-source.md) fecha a decisão J-P4 do
contrato de identidade/acesso, sem liberar produção ou conversão de HOME.

**J-7 entregue nesta execução:** `JournalSource.describeSource` produz descrição
neutra bounded, rejeita arquivo/cold/deprecated/review bloqueador e só extrai
links Markdown explícitos para candidatos de arestas. IDs de `Origin.file` agora
usam a identidade lógica da origem, estável diante de mudança de projeto ou
sessão; evidências continuam separadas por revisão material. Graphify e SQLite
aceitam commit/retract de origem file no adaptador versionado e preservam suporte
independente em nó partilhado. Testes verificam identidade e elegibilidade nos
dois pacotes; os testes de adapter exercitam Graphify e SQLite explicitamente.

**J-7 pendente:** o adaptador autorizado servidor, outbox durável para replay,
recovery ordenado e status Memory `synced` não foram conectados. Archive/rebuild,
revalidação de grants em busca/traversal/cache e cenários de indisponibilidade,
restart, corrida e ambos backends ainda exigem implementação integrada. Por
isso a API conserva `Memory pending` e nenhuma contribuição Journal é publicada
no grafo nesta entrega.

**J-8 entregue nesta execução:** `JournalMigration` converte entradas legadas
tipadas de forma determinística, preserva duplicatas por posição, autor/data/
referências como dados, não cria `verified` e valida contagens/hashes do
manifesto. O README existente documenta inventário, backup externo protegido,
revisão, corte e rollback preservando notas pós-conversão. A detecção de legado
não convertido segue falhando sem sobrescrita.

**J-8 pendente:** leitor/exportador do formato legado, escrita staged, registro de
ACL/identidade e endpoint/serviço de reconciliação idempotente não existem ainda.
Fixtures validam entradas tipadas normais/duplicadas, Unicode, referências,
timestamp não representável, identidade determinística, contagem e integridade
do manifesto; não incluem o parser/exporter do arquivo legado. Nenhum HOME real
foi inventariado, convertido ou alterado. A helper de conversão não escreve
bundle e não substitui essas etapas.

**J-9 entregue:** README e ADRs descrevem contrato e limites reais; `journal.md`
foi regenerado pelo gerador existente com status correto de bridge pending; ADR
index e referências do plano foram atualizados. Sem documentação de operações
indisponíveis como se fossem capabilities implementadas.

**Verificação:** 52 testes e typecheck do pacote Journal; 36 testes e typecheck
de Memory Graphify, incluindo commit/retract de origem file nos dois backends.
Nenhum teste demonstra o bridge Journal ponta a ponta. `docs:capabilities` e
`docs:capabilities:check` passaram. `git diff --check` fica registrado após
execução final desta mudança.

**Gate:** J-7/J-8 e J-5.5 continuam abertos, assim como G2. A decisão J-P4 foi
formalizada, mas o aceite da integração exige replay/rebuild, autorização atual,
Graphify/SQLite, conversão piloto e rollback em fixture antes de qualquer HOME
real.

### 8.1.6 Registro de Execução — início de J-10 (2026-10-14)

Autorização do operador: iniciar J-10 — Escrita Periódica Relacionada ao Dream.

**Fundação entregue:** `GlobalGraphOperations` agora publica cada conclusão
terminal elegível (`success|partial|failed`) em outbox durável com sequência
monotônica, `completionID` e tentativa server-owned. O registro de conclusão
contém o snapshot da operação; o estado `pending` só fica visível após confirmar
que a tentativa terminal aponta para ele. Recovery confirma a janela entre
persistir a operação e marcar a conclusão como committed. Resume incrementa a
tentativa sem regravar conclusões anteriores. Ack é persistido, consulta é
limitada a 100 itens e novas admissões são recusadas quando há 100 conclusões
sem ack. Estados Heartbeat continuam separados dos estados Dream; a integração
não altera configuração nem ativa o Dream.

**J-10 ainda incompleto:** a fila não tem claim/checkpoint por tarefa/fonte, nem
projeção autorizada de destino; o worker não chama `note.append`. A tarefa
`journalize-dream`, a skill `journaling-dream-worker` e o dispatcher integrado
ao Heartbeat aguardam os contratos de projeção/conteúdo de J-13 e os checkpoints
compartilhados de J-16, além do adaptador servidor autorizado. A capacidade de
100 itens é uma barreira de admissão, mas ainda não reserva capacidade antes de
cada tentativa; portanto não satisfaz sozinha a garantia de backpressure do
plano. Não se promete recuperar tentativas que já tenham sido sobrescritas
antes da instalação desta outbox. Nenhuma checkbox J-10 está concluída nesta
execução.

**Verificação:** `test/memory-global-operations.test.ts` cobre os dois backends,
sequência, snapshot, ack, recuperação após reabertura e uma segunda conclusão
terminal. O teste focado passou (4 testes, 48 assertions), `bun typecheck` do
pacote `packages/opencode` passou e `git diff --check` passou nos dois repositórios.

### 8.1.7 Auditoria — J-10 implementado em ambiente privado (2026-10-14)

Auditoria conduzida a partir do pedido do operador. Conferido no `HEAD`
(`c280cf1bd`) e no ramo local em
`source/opencode/`.

**Itens conferidos como prontos e referenciados:**

| Item | Status | Artefato |
|---|---|---|
| J-10.1 — Tarefa e skill | ✅ | [`dream-dispatcher.ts`](../../../source/opencode/packages/opencode/src/positronic/journal/dream-dispatcher.ts); [`positronic-heartbeat.ts:101-141`](../../../source/opencode/packages/opencode/src/cli/cmd/positronic-heartbeat.ts#L101-L141); [`journaling-dream-worker/SKILL.md`](../../share/templates/global-skills/journaling-dream-worker/SKILL.md) |
| J-10.2 — Checkpoints / claim atômico / lotes | ✅ | `HeartbeatTasks` + [`journal-dream.test.ts`](../../../source/opencode/packages/opencode/test/journal-dream.test.ts#L25-L200) |
| J-10.3 — Estados Dream global | ✅ | `global-graph-operations.ts` (`success/partial/failed`); teste de `cancelled` em `dream-snapshot.test.ts:30-38` |
| J-10.4 — Handoff durável + limits + recovery | ✅ | `HeartbeatTasks.LIMITS`; docstring `dream-dispatcher.ts` |
| J-10.5 — `note.append` idempotente via requestId | ✅ | `DreamSnapshot.requestKey`; teste em `dream-snapshot.test.ts:30-80` |
| J-10.6 — Projeção por destino | ✅ | `dream-dispatcher.ts:57-67` + teste `journal-dream.test.ts:26-93` ("preserves destination ACLs, omits private aggregates") |
| J-10.7 — Não habilitar Dream implicitamente | ✅ | `global-adapter.ts:69-72` e skill global |
| J-10.8 — Heartbeat x Dream states | ✅ | `RunStatus` em [`positronic-heartbeat/src/schema.ts`](../../../source/opencode/packages/positronic-heartbeat/src/schema.ts); `global-adapter.ts:85` |

**Adoção do atalho:**

- Gate por env `POSITRONIC_JOURNAL_OKF=1` (`bundle-store.ts:180` e
  `dream-journal.ts:97-99`). Sem a flag, `bundle-store` recusa escrever; sem
  ela, `enable` retorna `JournalError reason: "disabled"`.
- Backfill atômico: `--backfill available` reserva conclusões já persistidas
  no momento da ativação, marcado por `activatedAt`/`activationSequence`. Os
  attempts sobrescritos **não** são recriados.

**Pendências restantes (não fazem parte desta entrega):**

- Bridge J-16 (orquestração, quotas, retenção) — fora de J-10.
- Bridge J-7/J-8 (Memory broker e reconciliação) — fora do escopo já entregue.
- J-11 (`journaling-workflow` skill agêntica) e J-13.x (regras de
  síntese/projeção) — ainda não estão implementadas; J-13.1..J-13.5 do plano
  continuam propostas.
- J-12 — `AGENTS.md` ainda não cita a skill `journaling-workflow`; conferir
  decisão antes de tocar nesse template global.
- Ativação em HOME real continua proibida até G2.

**Conferência documental:** §0 do plano, ADRs 0023/0024/0025, READMEs dos
pacotes `positronic-journal` e `positronic-heartbeat`, e o
[`positronic-journal/README.md`](../../../source/opencode/packages/positronic-journal/README.md)
relêem J-10 em conformidade com a implementação privada atual.

### 8.1.8 Registro de Execução — J-5.5/J-7.x/J-8.x adicionáveis (2026-10-14)

Execução dos blocos estritamente adicionáveis do plano
[`POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md`](./POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md):
B (testes), F.1 (`LegacyJournalScanner`), F.2 (`Inventory.scan`/`exportScan`),
G.1 (`Reconciliation.verifyBundle`) e G.2 (`Reconciliation.replay`). Os blocos
A/C/D.4/G.5 que tocam HOME real seguem pendentes de autorização do operador,
conforme §9 do Stage II.

**Bloco B — testes de links Markdown:** adicionados 4 cenários em
[`source.test.ts`](../../../source/opencode/packages/positronic-journal/test/source.test.ts#L82-L113)
(preservação de fragmento + dedupe, recusa de URL/caminho relativo,
restrição de character class, ausência de edges por título/tag). Resultado:
8/8 testes verdes no arquivo, 19 expect() calls.

**Bloco F.1 — `LegacyJournalScanner`:** criado
[`legacy-scanner.ts`](../../../source/opencode/packages/positronic-journal/src/legacy-scanner.ts)
exportando `LegacyJournalScanner.scan({ origin, contents, scannedAt })` com
formatos determinísticos `v1-heading` e `v1-frontmatter`. Entradas vazias
retornam `[]`; formas não reconhecidas lançam
`Note.fail("invalid-input", "legacy-format-unrecognized")`. `sourceHash` é
SHA-256 sobre o conteúdo bruto e `position` é derivado por enumeração estável.
Re-exportado em [`src/index.ts`](../../../source/opencode/packages/positronic-journal/src/index.ts#L13)
como `LegacyScanner`.

**Bloco F.2 — `Inventory.scan`/`exportScan`:** criado
[`inventory.ts`](../../../source/opencode/packages/positronic-journal/src/inventory.ts)
com `scan(target, options)` e `exportScan({ ...scan, destination })`. Sem
default para `JOURNAL.md` além do parâmetro explícito do chamador; nenhum
caminho cai em HOME real. `ENOENT` é normalizado como resultado vazio;
`exportScan` grava relatório versionado (`positronic/inventory-report@v1`).

**Bloco G.1 — `Reconciliation.verifyBundle`:** adicionado em
[`reconciliation.ts`](../../../source/opencode/packages/positronic-journal/src/reconciliation.ts#L88-L106)
encapsulando `Conformance.inspect` em uma resposta read-only com
`documentCount`, `diagnostics`, `checkedAt` (normalizado ISO8601). Não há
efeito colateral nem escrita.

**Bloco G.2 — `Reconciliation.replay`:** mesmo módulo,
[`replay`](../../../source/opencode/packages/positronic-journal/src/reconciliation.ts#L122-L160)
função pura que projeta `ReplayProjection[]` por entrada convertida, com
`mode: "dry-run"` único aceito e recusa de qualquer outro modo via
`Note.fail("disabled", "reconciliation-replay-mode")`. `replayFromInventory`
encadeia `scan → readInventoryReport → replay` e exige `sourceHash`/`entryCount`
coerentes (recusa drift). Validação: `sourceHash` SHA-256 e `documentHash`
SHA-256 por projeção.

**Testes adicionados:**

- [`test/legacy-scanner.test.ts`](../../../source/opencode/packages/positronic-journal/test/legacy-scanner.test.ts) —
  5 cenários (heading parse, frontmatter parse com referências, vazio,
  formato não reconhecido, posições distintas).
- [`test/inventory.test.ts`](../../../source/opencode/packages/positronic-journal/test/inventory.test.ts) —
  3 cenários (ENOENT, formato reconhecido + recusa do não reconhecido,
  relatório schema-stamped).

**Testes ajustados:**

- [`test/reconciliation.test.ts`](../../../source/opencode/packages/positronic-journal/test/reconciliation.test.ts) —
  3 cenários (`verifyBundle` em raiz temporária, `replay` determinístico +
  recusa de modo não dry-run, `replay` rejeitando `sourceHash` inválido e
  posições duplicadas).

**Verificação final:**

| Alvo | Comando | Resultado |
|---|---|---|
| Pacote @positronic/journal | `bun test` | 69 pass / 0 fail / 268 expect() em 12 arquivos |
| Pacote @positronic/journal | `bun run typecheck` (`tsgo --noEmit`) | exit 0 |

**Pendências inalteradas (gate G2):** bloco A (`MemoryJournalAdapter` no
servidor), bloco C (`JournalOutbox`), bloco D.4 (lock adicional), bloco E
(`archive`/`restore` server-side), bloco G.5 (HTTP
`/positronic/journal/reconcile`). J-7/J-8 runtime permanecem fora do
escopo até autorização do operador, conforme §9 do Stage II.

**Conferência documental:** esta entrada atualiza o status do plano
principal para v17, registra a entrega adicionável e mantém G2 como
barreira para qualquer escrita em HOME real.

### 8.1.9 Registro de Execução — J-11 (2026-10-14)

Entrega adicionável do workflow agêntico, sem dependência de G2 e sem
escrita em HOME real. Marca todas as 5 caixas (J-11.1..J-11.5) e mantém a
tool agêntica em si (J-15) fora do escopo desta entrega.

**J-11.1 — Template global `journaling-workflow`:** criado
[`SKILL.md`](../../share/templates/global-skills/journaling-workflow/SKILL.md)
no padrão dos demais templates em `positronic/share/templates/global-skills/`.
Frontmatter com `name` e `description`; corpo cobre (a) sinal "avalia, não
obriga", (b) `journal_request`+`journal_append` com `requestId` durável,
(c) dedup por `(sessionID, goalID, outcome, startedAt, finishedAt)`,
(d) tratamento de erro `committed: false` via `journal_operation`,
(e) skip material como resposta operacional, não nota explicativa. Carregar
a skill **não** amplia grants nem credita verificação.

**J-11.2 — Avaliação de materialidade (pura):** função
`evaluateMateriality(activity, material)` em
[`campaign-notes.ts`](../../../source/opencode/packages/positronic-journal/src/campaign-notes.ts)
expõe o piso de 3 chamadas úteis como `USEFUL_CALL_EVALUATE_FLOOR` (e o
helper interno `EVALUATE_SIGNAL_MIN_USEFUL_CALLS`). O piso é **trigger
de avaliação, não gate de escrita**: outcome material com artefact
observável escreve mesmo abaixo do piso; `verification` sem artefact é
sempre skip; ausência de outcome material é sempre skip.

**J-11.3 — Composição e dedup:** `composeContent(input)` produz
`Note.Content` bounded; `composeBody(input)` delimita fronteira da
campanha + outcome line + evidência (em bullets) + próxima ação + aviso
sobre o `type`. `dedupDecision(input)` retorna `(key, requestId)`;
`requestKey` é `fingerprint("campaign:" + campaignKey)` e a chave
`campaignKey` é `fingerprint(JSON.stringify([version, sessionID, goalID,
outcome, startedAt, finishedAt]))` — não aceita `campaignId` livre do
cliente. `composeContent` lança `Note.fail("payload-too-large",
"campaign-body-limit")` quando o body ultrapassa `LIMITS.documentBytes`.

**J-11.4 — Ator e `verified`:** `Material.actor` é literal de 5 valores
(`Agent`, `Operator`, `GlobalAgent`, `AgentVerification`, `AgentInsight`);
o `type` da nota é `JournalEntry:<actor>` (e não `verified`, que fica
reservado a evento real). Testes pinam a presença de `JournalEntry:Agent`
e `JournalEntry:Operator` no `type` e a ausência de `verified` em
`tags`. Texto de fonte/operador é preservado como dado dentro do
`body`, não como inferência.

**J-11.5 — Testes determinísticos:** 11 cenários em
[`campaign-notes.test.ts`](../../../source/opencode/packages/positronic-journal/test/campaign-notes.test.ts):
floor exposto, `composeContent` com `JournalEntry:Agent`/Operator,
escrita para outcome material com artefact, escrita abaixo do piso,
recusa de `verification` sem artefact, estabilidade da `campaignKey`
para inputs estruturados equivalentes, variação da `campaignKey` por
sessionID/goalID/outcome/finishedAt, idempotência de `dedupDecision`,
limite de payload, schema strict com `onExcessProperty: "error"`.

**Verificação final:**

| Alvo | Comando | Resultado |
|---|---|---|
| Pacote @positronic/journal | `bun test` | 81 pass / 0 fail / 302 expect() em 13 arquivos |
| Pacote @positronic/journal | `bun run typecheck` (`tsgo --noEmit`) | exit 0 |

**Pendências inalteradas:** a tool agêntica
`journal_campaign_append` (ou equivalente) e a integração com o runtime
servidor continuam fora do escopo até J-15. J-12 (instrução no template
`AGENTS.md` e seed no HOME) também segue pendente, conforme §3.2 e §8.2
do plano.

### 8.1.10 Registro de Execução — J-12 (2026-10-14)

Entrega adicionável da instrução global e instalação de skills, sem
dependência de G2 e sem escrita em HOME real. Marca todas as 4 caixas
(J-12.1..J-12.4); tool agêntica e runtime servidor seguem fora do escopo
até J-15.

**J-12.1 — Instrução curta no template `AGENTS.md`:** regra adicionada
na seção "Action and persistence" do
[template](../../share/templates/identity/AGENTS.md): para uma campanha
ativa, avaliar a skill global `journaling-workflow` no fim do trabalho,
antes do encerramento ou handoff. Três chamadas úteis são **sinal para
avaliar, não obrigação de escrever**; nota única de campanha apenas
quando o outcome é material e `journal_append` é permitido pela policy
vigente; carregar a skill não amplia grants.

**J-12.2 — Seed genérico (0700/0600):** novo módulo puro
[`seed-templates.ts`](../../../source/opencode/packages/positronic-skill-workshop/src/seed-templates.ts)
no pacote `@positronic/skill-workshop`. Funções: `seedSkill`,
`seedAll`, `discoverSkills`, `upgradeDiff`, `upgradeSkill`, `upgradeAll`,
`bundledContent`. Constantes `DIRECTORY_MODE = 0o700`, `FILE_MODE =
0o600`; `seedSkill` resolve `globalSkillDirectory(home, name)` e aplica
modos via `mkdir({mode, recursive})` + `chmod` (e `ensureRoot` no
`globalSkillsRoot(home)`). `BUNDLED_SKILLS = ["journaling-workflow",
"journaling-dream-worker", "memory-navigation-workflow"]` é a fonte de
verdade para `seedAll`/`upgradeAll`. Mirrors em
`packages/positronic-skill-workshop/assets/<name>/SKILL.md` derivam dos
templates em `positronic/share/templates/global-skills/`; o módulo é
efetivamente apátrida (sem `Effect`/camada) e reutilizável por
CLI/HTTP/servidor no futuro. Namespace `SeedTemplates` re-exportado em
[`index.ts`](../../../source/opencode/packages/positronic-skill-workshop/src/index.ts).

**J-12.3 — Upgrade sem sobrescrita + consentimento:** `seedSkill`
retorna `outcome: "skipped"` quando o destino já existe (preservando
edição local). `upgradeSkill(home, skill, proposed, options)` produz
sempre um `UpgradeResult` com diff unificado (`kind ∈ {"context",
"added", "removed"}`) e **só escreve** com `options.confirm === true`;
caso contrário devolve `UpgradeApplyResult { applied: false, outcome:
"absent" }`. `upgradeAll` é proposal-only e devolve `{ identical,
absent, results }` para revisão do operador skill-a-skill antes do
consentimento.

**J-12.4 — Testes determinísticos:** 12 cenários em
[`seed-templates.test.ts`](../../../source/opencode/packages/positronic-skill-workshop/test/seed-templates.test.ts)
usando `mkdtemp` + `tmpdir` (HOME isolado por cenário, sem tocar o HOME
real):

1. `seedSkill` cria diretório e arquivo com modos `0o700`/`0o600`.
2. `seedSkill` é não-destrutivo: edição local do operador sobrevive a
   re-seed (`outcome: "skipped"`).
3. `seedSkill` rejeita `home` relativo e nome de skill inválido.
4. `_testing.assertUnderRoot` recusa alvo fora de `globalSkillsRoot`.
5. `seedAll` planta as 3 skills bundled e não reporta ausentes.
6. `discoverSkills` lista as bundled após seed.
7. `discoverSkills` é vazio em HOME novo.
8. `upgradeDiff` é `identical` quando o arquivo bate com a proposta.
9. `upgradeDiff` retorna linhas `added`/`removed` em mudança real.
10. `upgradeSkill` sem `confirm` retorna o diff **sem** escrever.
11. `upgradeSkill` com `confirm` re-escreve e reaplica `0o600`.
12. `upgradeAll` é proposal-only: `applied: false` em todos os entries e
    `identical` cobre as 3 skills bundled.

Nenhum script shell é invocado: o módulo é uma biblioteca TS consumida
por `bun test`. Defesa path-traversal: `assertUnderRoot` recusa
`relative(root, target)` que comece com `..` ou que escape do root.

**Verificação final:**

| Alvo | Comando | Resultado |
|---|---|---|
| Pacote @positronic/skill-workshop | `bun test` | 40 pass / 0 fail / 99 expect() em 5 arquivos (12 novos em `seed-templates.test.ts`) |
| Pacote @positronic/skill-workshop | `bun run typecheck` (`tsgo --noEmit`) | exit 0 |
| Pacote @positronic/journal (regressão) | `bun test` | 81 pass / 0 fail / 302 expect() em 13 arquivos |
| `bun run typecheck` no monorepo | turbo (cached) | falha pré-existente em `@opencode-ai/console-support`/`@opencode-ai/console-function` (`resource.node.ts`), fora do escopo desta entrega; pacotes `@positronic/*` tocados seguem exit 0 |

**Pendências inalteradas:** A (MemoryJournalAdapter), C (JournalOutbox),
D.4 (lock), E (archive/restore), G.5 (HTTP `/positronic/journal/reconcile`),
J-14/J-15/J-16/J-17 e a tool agêntica `journal_campaign_append`
continuam fora do escopo até J-15 e G2.

### 8.1.11 Registro de Execução — Bridge, inventário e reconciliação dry-run (2026-10-14)

Autorização do operador: executar os itens ainda pendentes de J-1 a J-13,
incluindo runtime e testes em fixtures. O Gate G2 continua impedindo aplicação
de conversão em HOME real antes da revisão do inventário; nenhuma gravação foi
feita nos journals reais.

**J-7.1/.2/.4/.7 — bridge privada implementada:** `JournalAccess` chama o
commit server-only de Memory depois de resolver a nota com o principal
autorizado. A origem usa `(bundleId, noteId)` estável, a revisão segue o
documento completo e links geram suportes de edge somente depois de resolver
cada destino existente/autorizado. O SQLite outbox persiste pending/sent/dead,
leases, tentativas, retry, marcador de publicação e supressão; a recuperação
periódica revalida sessão, revisão e autorização. Ausência do banco é estado
vazio, sem criar storage na leitura. `read` e mutação reportam o status atual;
`list`/`search` locais continuam disponíveis durante atraso; a barreira de
publicação filtra query/traversal Graphify e SQLite. Archive suprime a revisão
antes de tentar retrair suporte próprio.

**J-8.1 — scanner real ampliado:** `LegacyJournalScanner` agora lê também os
markers binários do `MarkdownJournalStore` release F1 (`positronic-journal` e
`positronic-entry` base64url), preservando posição, conteúdo, autor,
timestamp e referências, inclusive corpos repetidos. Inventário valida UTF-8
fatal, confinamento e symlinks. Backup gzip e SHA-256 revalida o hash da origem,
usa staging privado e publicação sem overwrite. Relatório fixture é 0600.

**J-8.3/.4 e J-5.5 — fixture acceptance:** teste integrado compõe arquivo
legado → inventário → backup → notas staged → manifest/conformance → dry-run;
notas idênticas viram `skip` e a chave de replay é estável em reexecuções. A
integração de runtime usa servidor autenticado, provider local, projeto/HOME
temporários e Graphify real; prova `pending` até a publicação, depois `synced`,
leitura local, busca/list status, restart e revogação. Graphify e SQLite têm
provas de filtro pela marca durável.

**Inventário real somente leitura:** foram encontrados quatro `JOURNAL.md` em
`/home/bill/.positronic/journals/`; o scanner reconheceu os quatro como o
formato F1 marker e obteve 91, 1, 14 e 11 entradas (117 no total), sem drift
entre duas leituras por arquivo. Nenhum writer foi suspenso e nenhum backup,
relatório ou bundle real foi escrito. O inventário precisa ser revisado antes
de conversão.

**Fechados após 2026-10-14 (Blocos 1–5):** J-5.5 (piloto G2 — bridge replay/indisponibilidade/provider Global Agent com budget e preview integrado, 5/5 em [`journal-bridge-g2.test.ts`](../../../source/opencode/packages/positronic-journal/test/journal-bridge-g2.test.ts) — commit [`73173f933`](../../../source/opencode/), bump [`895dcbcbe`](file:///home/bill/Projects/alternative-positronic)); J-7.3 (archive + restore + retract recovery + ACL revocation, 5/5 em [`restore-recovery.test.ts`](../../../source/opencode/packages/positronic-journal/test/restore-recovery.test.ts) — commit [`eb1cf4fe2`](../../../source/opencode/)); J-7.6 (replay out of order, source revoked, cold during pending, concurrent replays, 4/4 em [`bridge-adversarial.test.ts`](../../../source/opencode/packages/positronic-journal/test/bridge-adversarial.test.ts) — commit [`eb1cf4fe2`](../../../source/opencode/)); J-8.3/.4 (dry-run, apply idempotente, source-hash drift, document hash divergence, 4/4 em [`reconciliation-apply.test.ts`](../../../source/opencode/packages/positronic-journal/test/reconciliation-apply.test.ts) + `Reconciliation.apply` journal-injectable — commits [`8a9a16243`](../../../source/opencode/) e [`aa81ad9db`](../../../source/opencode/)); endpoint G.5 `/positronic/journal/:key/reconcile` operator-only — commit [`a1a14218c`](../../../source/opencode/), bump [`1506c19da`](../../../source/opencode/). J-8.1 pause gate operator-only concluído; o relatório GLOBAL_IMPORT registra a revisão de integridade local das 117 entradas. G2 completo em HOME real e rollback permanecem abertos. J-15.2 (7/7 protection-bypass) e J-15.7 (8/8 reinforce-semantic) fecham a cobertura adversarial de J-15.

**Verificação desta execução:** pacote `@positronic/journal`: 94 testes/363
assertions e typecheck aprovados. `@positronic/memory-graphify`: 18/118 em
Graphify+SQLite. Host opencode: typecheck e integração de processo Journal→Memory
Graphify aprovados (1 teste, 22 expectativas), incluindo shutdown, restart e
revogação; HTTP/CLI Journal: 9 testes/48 expectativas. `docs:capabilities:check`
e `git diff --check` passaram nos dois repositórios.

### 8.1.12 Registro de Execução — Recovery lazy e verificação final (2026-10-14)

O worker do outbox agora só agenda retry quando encontra intents `pending` ou
`sent` ainda sem marcador de publicação. Isso mantém recovery periódico para
falhas transitórias e evita deixar timer ativo em servidores sem pendências.
O teste real de processo confirmou encerramento limpo, reinício e revogação.

O inventário real continua somente leitura: quatro journals F1 marker, 117
entradas, hashes estáveis na dupla leitura. O relatório sanitizado, sem corpos
de notas, está em `/tmp/positronic-journal-inventory-review-20261014.json`.
Nenhum writer foi suspenso, nenhum backup foi criado e nenhum bundle real foi
alterado. A revisão humana desse relatório continua sendo o gate antes de
qualquer conversão de HOME.

Permanecem pendentes no escopo J-1..J-17: revisão humana do inventário e
execução autorizada de reconciliação para J-8.1 (a parte automatizada — pause
gate, backup, listing — está fechada); execução fora de fixtures até o gate G2.
J-15.6 (`purge` administrativo) e J-19..J-21 (manutenção, saúde e aceite
completo da TUI) seguem pendentes. J-18 foi executada e está registrada na
seção 8.1.13.

### 8.1.13 Registro de Execução — J-18 (2026-10-15)

Autorização: pedido explícito do operador para implementar **J-18 — Layout, Lista e Registro**, acionada por `/journal-navigator`. O alias `/journal` resolve o mesmo comando; `/journal-read` e `/journal-add` continuam conversacionais.

O módulo `packages/tui/src/feature-plugins/positronic/journal/` substitui `JournalView`: schemas `Note.Page`/`Note.Detail` compartilhados, API autenticada de notas, seleção por noteId, paginação de 50, filtros/busca no servidor e alvo global/projeto explícito. Estado conserva uma página, um detalhe, até 32 cursores e respostas de até 256 KiB. Requests cancelados e identidades de request impedem aplicar respostas obsoletas; cursor stale reinicia a geração e procura a seleção ainda legível sem acumular páginas.

Frame compacto e janela de linhas preservam o espaço útil; >=120 colunas mostram lista/detalhe e terminais menores alternam panes. Detalhe apresenta noteId/revision completos, body/documento canônico sanitizados e sync. Leituras são inertes e não disparam links, editor ou mutação. Registro, teclado/mouse, cinco dimensões, resize/retorno, busca fora da primeira página, latência/revogação e estados explícitos foram exercitados em renderer terminal/API fake.

Evidências e a falha independente de Schedules na suíte ampla estão no [relatório J-18](../reports/POSITRONIC_JOURNAL_J18_EXECUTION_2026-10-15.md). Esta entrega não libera J-19..J-21, G5 nem conversão/ativação em HOME real.

### 8.1.14 Registro de Execução — J-19–J-21/G5 (2026-10-15)

Autorização: pedido explícito do operador para executar J-19, J-20 e J-21 em
sequência. Entregues manutenção com direitos efetivos, confirmações fixando
alvo/revisão, requestId assinado e consulta de commit incerto; histórico próprio
paginado, reviews com confiança textual/sugestões filtradas, importância/uso e
saúde com cobertura/data/limites explícitos. `p` passa a proteger e `t` escolhe
o alvo; `]` abre ciclo/revisões e `o` preserva acesso ao documento OKF.

G5 validado em HOME temporário com renderer OpenTUI e servidor HttpApi TCP
autenticado por tokens de fixture, incluindo resposta perdida após commit e
revogação. São 25 snapshots nas cinco resoluções, corpus sintético de 2000
notas com uma página/detalhe em memória, concorrência e captura de atalhos.
Os resultados e a falha preexistente de Schedules estão no
[relatório J-19–J-21](../reports/POSITRONIC_JOURNAL_J19_J21_EXECUTION_2026-10-15.md).
Isto não conclui o plano inteiro: o aceite G2 em HOME real permanece pendente.
Purge físico foi rejeitado nesta revisão e a política de retenção foi ratificada
na ADR 0030. A revisão de integridade das 117 entradas foi registrada no relatório de importação;
ela não equivale a revisão semântica humana individual.

### 8.1.15 Auditoria — J-1/J-2/J-3/J-4 (2026-10-15)

Auditoria estática de J-1 (HTTP final e autoridade de acesso), J-2
(comandos humanos e conversacionais), J-3 (testes do serviço) e J-4
(decisões e documentação de contratos). Os itens marcados em §J-1..§J-4
foram conferidos contra o código atual e a documentação vigente.

**J-1:** cadeia HTTP → `JournalAccess.context` → `BundleJournalStore`
revalidada; nenhum vazamento de códigos de erro internos em mensagens
500. `delegatedActor` em `JournalAccess.compactWithContext` corrigido
para que delegação runtime de compact não herde o `sessionID` do
operador (J-1.D), evitando `session-unavailable` no fan-out archive
quando o compact é disparado sem sessão de agente.

**J-2:** `/journal-add` e `/journal-read` agora envelopam o payload
JSON em bloco ` ```json ` e adicionam guarda explícita de
"untrusted JSON data" (J-2.A), mitigando o vetor de prompt injection
nos campos do request. Os testes de template (`test/command/journal.test.ts`)
foram ajustados para validar a nova forma renderizada.

**J-3:** o teste de "forged principal" em
`protection-bypass.test.ts` foi reescrito para fixar a defesa real
(J-3.A): um principal com `revalidate: () => false` é rejeitado no
`request` com `code: "authorization-changed"`, sem depender de
`note-protected` para mascarar a falha. Suíte
`service.test.ts` + `protection-bypass.test.ts` + `restore-recovery.test.ts`:
17/17 verdes.

**J-4:** ADR 0008 mantém supersessão parcial explícita pela ADR 0023;
ADR 0023 autoriza a fundação; ADRs 0005/0022 foram revisadas
individualmente. A ADR 0022 tinha perda sistemática de acentos na
seção "Decisão", em desacordo com a seção "Revisão Journal — J-17";
foi normalizada para português com acentuação coerente (correção
copyedit, não-decisão). `bun run docs:capabilities:check` continua
verde após a mudança. Índice de ADRs/README de planos não exige
atualização: status "em execução (v30)" do plano Journal já
documenta que J-18–J-21/G5 foram entregues em HOME isolado e que
J-15.6, quota conjunta/retenção e revisão humana em HOME real
permanecem pendentes — a regra J-4.4 foi respeitada.

Nenhuma regressão introduzida; nenhuma ADR nova precisou ser alocada.

### 8.1.16 Auditoria — J-5/J-6/J-7 (2026-10-15)

Auditoria estática de J-5 (integração das superfícies), J-6 (Bundle OKF
e corte do legado) e J-7 (fonte Journal no grafo global). Os itens
marcados em §J-5..§J-7 foram conferidos contra o código atual.

**J-5:** cadeia HTTP → `JournalAccess.context` → `BundleJournalStore`
revalidada, incluindo o caminho do `journal-bridge-g2.test.ts`, que
estava apontando para `packages/positronic-journal/test/` mas vive em
`packages/opencode/test/`. O link foi corrigido em §J-5.5 (5/5
verdes). `JournalView` foi substituído por `journal-navigator` em
J-18, conforme o próprio plano já indicava; o trecho em §J-5.3
permanece coerente com essa transição.

**J-6:** `markdown-store.ts` foi removido do código; `BundleJournalStore`
é a única store. `journalPathForProject` continua retornando o
caminho do arquivo `JOURNAL.md` legado com um comentário explícito
("Legacy inventory/backup locator only. Never returns an OKF bundle
directory"), preservando o contrato de J-6.2 sem silenciar a mudança
semântica. `Content.type` é `Text` (string não vazia, ≤1024), o que
implementa a regra J-6.4 de aceitar tipos conhecidos e não rejeitar
tipos desconhecidos; `ENTRY_TYPES` em `note.ts` lista os seis tipos
previstos. `positronic-global-agent` importa apenas
`@opencode-ai/core/effect/app-node` e `@opencode-ai/core/fs-util`, sem
`MemoryAccess`/`JournalAccess` ou runtime `opencode`, validando o
isolamento de J-6.6. `okf_version: "0.2"` é gravado por
`bundleIndexPath` no root do bundle, conforme J-6.8. `bundle-store` +
`conformance`: 27/27 verdes.

**J-7:** `JournalSource.describeSource` em `source.ts` produz uma
`SourceDescription` neutra; `MemoryAccess.journalCommit` no pacote
`opencode` é o adaptador server-owned. `JournalOutbox` (`outbox.ts`)
mantém status `pending | sent | dead` com lease/retry/dead-letter.
`markdownNoteLinks` em `source.ts` exige o caminho canônico
`notes/<id>.md` (regex restrito), sem permitir que título/tag criem
edge — exatamente a regra J-7.4. Identidade estável entre sessões
(mesmo `sourceId` para a mesma nota, independentemente de
`sessionID`) e distinção entre projetos são validadas no
`source.test.ts`. `restore-recovery` (J-7.3) 5/5, `bridge-adversarial`
(J-7.6) 4/4, `journal-context` (J-7.7) 2/2.

Nenhuma regressão introduzida; nenhuma ADR nova precisou ser alocada;
próximo ID livre permanece `0029`. O link quebrado de J-5.5 foi a
única correção material desta varredura.

### 8.1.17 Auditoria — J-8/J-9 (2026-10-15)

Auditoria estática de J-8 (conversão manual e reconciliação) e J-9
(documentação da capability final). Os itens marcados em §J-8..§J-9
foram conferidos contra o código atual.

**J-8:** o pause gate operator-only está em
`packages/positronic-journal/src/pause.ts`, com `isPausedSync`,
`setPause`, lock em `<home>/journal-state/pause.lock` (modo 0600,
propriedade verificada por uid). `convertLegacyEntries` em
`migration.ts` é um helper puro que valida posições únicas e nunca
publica um bundle. `bundle-store.ts:338` recusa o novo API com
`legacy-conversion-required` quando o `JOURNAL.md` legado existe.
`Inventory.scan`/`exportBackup`/`exportScan` operam contra HOME
explícita e nunca gravam no HOME real sem `convertedAt` revisado.
`Reconciliation.apply` em `reconciliation.ts` é idempotente e rejeita
drift de hash de fonte. README do pacote (linhas 259-325) traz o
playbook J-8 com 6 passos numerados e o procedimento de rollback.
Cobertura: `pause-gate.test.ts` (5/5 pause), `inventory.test.ts` (7/7),
`reconciliation-apply.test.ts` (4/4), commit `8a9a16243` +
`aa81ad9db`. O link em §J-8.1 apontava para `service.test.ts` e
`legacy-inventory.test.ts`; ambos estavam errados (o pause-gate vive
em `pause-gate.test.ts` e o inventário em `inventory.test.ts`); os
dois links foram corrigidos.

**J-9:** `journal.md` documenta as 12 capabilities com `@capability`
no `service.ts` (`note.read`, `note.history`, `note.list`,
`note.search`, `note.append`, `note.update`, `note.delete`,
`note.index`, `storage.stats`, `note.request`, `note.operation`,
`reconcile`). O `runtimeStatus` no topo do documento já menciona
J-15 (lifecycle/archive/restore/compaction) e J-16 (cadência,
delegação, disco), atendendo a regra J-9.2 sobre "operações
adicionais". Os 7 métodos J-15 (`setProtected`, `setLifecycle`,
`flagForReview`, `resolveReview`, `reinforce`, `compact`, `restore`)
não têm `@capability` no `service.ts` porque são operações
server-only expostas via `JournalAccess` no pacote `opencode`
(capacidades `journal_protect`, `journal_lifecycle`,
`journal_review`, `journal_reinforce`, `journal_compact`,
`journal_restore`); a regra J-9.1 sobre "anotações implementadas de
`note.*`" não obriga incluí-los no `journal.md`. `docs:capabilities:check`
permanece verde. Os links do `journal.md` para ADRs (`0023`, `0026`,
`0027`) batem com a numeração do `docs/decisions/README.md`.

Nenhuma regressão introduzida; nenhuma ADR nova precisou ser alocada;
próximo ID livre permanece `0029`. O link quebrado de §J-8.1 foi a
única correção material desta varredura.

### 8.1.18 Auditoria — J-10/J-11 (2026-10-15)

Auditoria estática de J-10 (escrita periódica Dream) e J-11 (escrita
agêntica após campanhas). Cobertura revalidada: `journal-dream.test.ts`
(12/12 em `packages/opencode/test`), `dream-snapshot.test.ts` (2/2 em
`positronic-journal/test`), `campaign-notes.test.ts` (8/8) e
`campaign-tool.test.ts` (5/5). `LIMITS = { sources: 2048, bytes: 64 MiB,
payload: 16 MiB }` em `task-store.ts:13` bate com §J-10.4. Texto literal
do prompt Heartbeat (`global-adapter.ts:69-72`) e a frase da skill
`journaling-dream-worker/SKILL.md:11` confirmam J-10.7. Composição
`composeContent`/`evaluateMateriality` em `campaign-notes.ts` com
schemas `onExcessProperty: "error"` e `documentBytes > LIMITS.documentBytes`
lançando `payload-too-large/campaign-body-limit`.

**Bug J-10.A** — CLI `journalize-dream enable` em
`packages/opencode/src/cli/cmd/positronic-heartbeat.ts:108-141`
validava apenas `--session` e `--backfill`. O plano promete
`--acknowledge 'JOURNALIZE DREAM'` obrigatório no enable; o servidor
rejeita silenciosamente com `task-acknowledgement-required` em
`dream-journal.ts:207-208`. Adicionada validação no CLI antes de
invocar `journal.configure` para falhar com mensagem clara
(`enable requires --acknowledge 'JOURNALIZE DREAM'`).

**Bug J-10.B** — referência de linha errada em §J-10.3:
o predicado `["success","partial","failed"].includes(op.state)` está em
`dream-dispatcher.ts:41`, não `:46`. Corrigido.

**Bug J-10.C** — referência de linha errada em §J-10.8:
`heartbeat.completeRun(run.id, ...)` está em `global-adapter.ts:89`,
não `:85`. Corrigido.

**Cobertura de testes em J-10.2** — a frase "`(2 cenários: ACL privada
e 105 conclusões entre ticks + restart)`" não refletia os 12 testes
existentes. Atualizado para `12/12` com casos de morte
(reserved/terminal/handoff) e ordem por publicação.

Sem nova ADR alocada; próximo ID livre permanece `0029`.

### 8.1.19 Auditoria — J-11/J-12/J-13 (2026-10-15)

Auditoria estática de J-11 (escrita agêntica), J-12 (instalação global)
e J-13 (formato do snapshot Dream). Cobertura revalidada:
`campaign-notes.test.ts` (11/11 — confere com a contagem de §J-11.5),
`campaign-tool.test.ts` (5/5), `seed-templates.test.ts` (12/12) e
`dream-snapshot.test.ts` (2/2). `BUNDLED_SKILLS` em `seed-templates.ts:231`
confirma os 5 templates atualmente no escopo de seed.

**Bug J-12.A** — `seed-templates.ts:91` trazia o ternário
`outcome: existing === content ? "skipped" : "skipped"`, com ambos os
ramos idênticos. Era código morto/desnecessariamente confuso: a função
já tinha saído cedo quando `existing === null`, então a comparação não
afetava o resultado. Simplificado para `outcome: "skipped"`. Sem
mudança de comportamento; 12/12 testes permanecem verdes.

**Bug J-12.B** — §J-12.2 e §J-12.4 declaravam `BUNDLED_SKILLS` com 3
skills. O array em `seed-templates.ts:231` foi expandido para 5
(`journaling-workflow`, `journaling-dream-worker`,
`memory-navigation-workflow`, `memory-maintenance`, `memory-care`).
Texto do plano atualizado para refletir a lista real e mencionar a
expansão.

**Bug J-13.A** — §J-13.4 citava `dream-snapshot.ts:51` para
`occurred_at = projection.finishedAt`. A linha real é `:54`; `:51` é o
`type: "JournalEntry:DreamSystem"`. Corrigido.

**Bug J-13.B** — §J-13.5 citava `dream-snapshot.ts:16-17` para
`DreamSnapshot.requestKey`. A definição real está em `:39-40`. Corrigido.

**Bug J-13.C** — §J-13.5 citava `dream-dispatcher.ts:74-79` para o
operational skip `delete → none`. O código que faz essa distinção está
em `:102-104` (`op.action === "delete" ? "administrative-delete" :
!op.sources.length ? "no-verified-source" : undefined`). Corrigido.

Sem nova ADR alocada; próximo ID livre permanece `0029`.

### 8.1.20 Auditoria — J-14/J-15 (2026-10-15)

Auditoria estática de J-14 (schema/estado de manutenção) e J-15
(manutenção autorizada e transações). Cobertura revalidada:
`protection-bypass.test.ts` (7/7) e `reinforce-semantic.test.ts`
(8/8). `service.ts` expõe 19 métodos; os 7 cobrem J-15.1
(`setProtected`, `setLifecycle`, `flagForReview`, `resolveReview`,
`reinforce`, `compact`, `restore`), mais `repoMaintenance`/`agingCandidates`
em manutenção administrativa.

**J-14 — schema/parsers puros:** `protected_writer_only` é
rejeitado em `okf.ts:43-44` com `journal-derived-rights`; `cold-missing-cooled-at`
diagnóstico em `maintenance.ts:180`; `transitionLifecycle` (`:165-176`)
aplica `cooled_at` em cold e o remove em active; ID determinístico de
Review via SHA-256 de `(noteId, kind, source, rule_version)`
(`maintenance.ts:120-128`); `blocksRecall` em `:158` decide quem trava
default recall (cinco dos sete kinds); `upsertReview` (`:131-147`)
preserva `flagged_at` original em re-flag; `reopenReview` (`:150-156`)
preserva `flagged_at` e zera `resolved_at`. Tudo confere com §J-14.

**Bug J-14.A (clarificação de redação em §5.1)** — A enum Percival
descrita em §5.1 (9 valores: `isolation_90d`, etc.) é da **referência
externa**, não do código. A enum `ReviewKind` adotada em
`packages/positronic-journal/src/maintenance.ts:6-14` traz 7 valores
(`contradiction`, `stale`, `duplicate`, `unsupported`, `low-confidence`,
`superseded`, `incomplete`). A redação anterior ("enum ReviewKind
conferido possui nove") era ambígua — soava como enum do código que não
é. Reescrito para deixar claro que a enum Percival é conceitual da
referência e o código adota outra taxonomia de 7 valores.

**J-15 — operações de manutenção:** `access.ts:35` lista `repoMaintenance`
como mutation exposta; `:136-146` aplica `journal_protect`/`journal_lifecycle`/
`journal_review`/`journal_reinforce`/`journal_restore`/`journal_compact`
em `JournalAccess`. `CompactRequest` em `note.ts:104-110` traz `dryRun`,
`sources`, `synthesis`. `compact` em `bundle-store.ts:1066-1085` recusa
quando `input.dryRun` (read-only) e exige `principal.compact` agent-only.
`maintenance-dispatcher.ts:12-13` trava `coldDays: 90`, `archiveDays: 180`,
e o comentário `:132` referencia a regra "Six calendar months remains a
lower bound for substitution (ADR 0026)", confirmando §J-15.3. `service.ts`
expõe os 7 métodos da J-15.1 com `@capability` ausente (rotas server-only
via `JournalAccess`), conforme registrado em 8.1.17.

Sem nova ADR alocada; próximo ID livre permanece `0029`.

### 8.1.21 Auditoria — J-16/J-17 (2026-10-15)

Auditoria estática de J-16 (cadências/política/disco) e J-17 (ADRs e
contrato de manutenção). Cobertura revalidada:
`journal-maintenance.test.ts` (6/6 em `packages/opencode/test`) cobrindo
cadência/restart/claims, dry-run + budget, unknown/protected,
weekly-compaction delegation, deny-stability e validação de budgets/CAS.
ADRs 0022/0024/0026/0027/0028 existentes; ADR 0028 é o último alocado.

**Bug J-16.A (clarificação em §J-16.4)** — O item original descrevia o
fluxo como "stats -> candidatos -> dry-run -> ações permitidas ->
reconciliação -> relatório". O relatório de execução e o código em
`maintenance-dispatcher.ts`/`maintenance-runtime.ts` traduzem isso
como "inventário autorizado da fonte -> candidatos -> plano durável ->
ações permitidas -> reconciliação canônica -> relatório". Reescrito
para usar a nomenclatura do relatório, que reflete o pipeline real
(`authorize.connections` + `apply.candidate` com revalidação de claim,
origem e policy antes da ação).

**Observação J-16.B (clarificação em §J-16.10)** — A entrega cita
explicitamente "logs de recuperação, tombstones" além de
"arquivos/backups/gerações". §J-16.10 atualizado para refletir
`retain-all-until-policy` (palavra-chave do `JOURNAL_MAINTENANCE.md`)
e listar tombstones.

**J-17** — ADR 0028 (`journal-operational-contract.md`) consolida a
operação consolidada e remete a `JOURNAL_MAINTENANCE.md`; ambos os
arquivos existem. ADR 0022 (fonte file + retenção) é referenciada em
J-17.2 e a ADR confirma `Origin (session/manual/file, este sob ADR
0024)`. §J-17.4 promete "nenhum `--preset` ou `--everyMs` inexistente
apresentado como comando atual" — o CLI real expõe `--every`
(string parsing para ms), nunca `--everyMs` direto, e nenhum
`--preset` foi encontrado. Cobertura de comandos
(`journal-add`/`journal-read` em J-2, `journalize-dream status|enable|pause`
e `memory-maintenance status|disk|enable|pause`) confere com o contrato.

Sem nova ADR alocada; próximo ID livre permanece `0029`.

### 8.1.22 Auditoria — J-18/J-19/J-20/J-21 (2026-10-15)

Auditoria estática de J-18 (Layout/Lista/Registro), J-19 (Ações de
Ciclo de Vida), J-20 (Saúde/Reforço/Limites), J-21 (Documentação e
Validação TUI). Cobertura revalidada em `packages/tui/test/feature-plugins/positronic/`:
`journal-route.test.tsx` (2/2), `journal-navigation.test.tsx`,
`journal-workspace.test.tsx`, `journal-actions.test.tsx`,
`journal-inspection.test.tsx`, `journal-maintenance.test.tsx` —
total **43/43** com 25 snapshots conforme [relatório J-19..J-21](../reports/POSITRONIC_JOURNAL_J19_J21_EXECUTION_2026-10-15.md).
`httpapi-positronic-journal.test.ts` autenticado em HOME isolado,
7 mutações reais (esfriar/proteger/sinalizar/resolver/desproteger/arquivar/restaurar).

**Bug J-18.A (grafia do comando TUI)** — O plano, o `routes.tsx:141`,
o `journal-route.test.tsx`, o template `journal-read.txt`, o
`JOURNAL_MAINTENANCE.md`, o `README.md` (superprojeto e submódulo),
o `TEST-GUIDE.md` e os relatórios J-18/J-19..J-21 citavam a grafia
histórica `/jornal-navigator` (com 2 'n', "jornAL-navigator") como
alias histórico do comando `/journal-navigator` (grafia pretendida
em inglês). O usuário definiu que **a grafia pretendida é a em
inglês `/journal-navigator`** — sem alias `/jornal-navigator`.
A grafia portuguesa "jornal" pode permanecer no texto corrido
(uso como substantivo), mas o alias de comando `/jornal-navigator`
foi removido.

**Correções aplicadas:**

| Local | Antes | Depois |
|---|---|---|
| `packages/tui/src/feature-plugins/positronic/routes.tsx:141` | `slashAliases: ["journal", "jornal-navigator"]` | `slashAliases: ["journal"]` |
| `packages/tui/test/feature-plugins/positronic/journal-route.test.tsx:71,73` | aliases `["/journal", "/jornal-navigator"]` e exclusões idem | aliases `["/journal"]` e exclusões `["/journal-read", "/journal-add"]` |
| `packages/opencode/src/command/template/positronic/journal-read.txt:2` | "the full /jornal-navigator arrives in J-18" | "the full /journal-navigator arrives in J-18" |
| `packages/positronic-journal/README.md:191` | "the complete /jornal-navigator route" | "the complete /journal-navigator route" |
| `positronic/README.md` (linhas 25 e 82) | "(aliases `/journal` e `/jornal-navigator`)" | "(alias `/journal`)" |
| `positronic/TEST-GUIDE.md:1009` | "aliases `/journal` e `/jornal-navigator`" | "alias `/journal`" |
| `docs/guides/JOURNAL_MAINTENANCE.md:223` | "`/journal-navigator`, `/journal` e `/jornal-navigator`" | "`/journal-navigator` e `/journal`" |
| `positronic/docs/reports/POSITRONIC_JOURNAL_J18_EXECUTION_2026-10-15.md:9` | "grafia histórica `/jornal-navigator` são aliases" | "`/journal` é alias de `/journal-navigator`" |
| `positronic/docs/reports/POSITRONIC_JOURNAL_J19_J21_EXECUTION_2026-10-15.md:9-10` | "preserva os aliases `/journal` e `/jornal-navigator`" | "preserva o alias `/journal`" |
| `POSITRONIC_CAPABILITY_JOURNAL_PLAN.md` (linhas 7, 526, 610, 682, 1190, 1972, 1992) | menções a `/jornal-navigator` | removidas em favor de `/journal-navigator` (alias `/journal`) |

`grep -r 'jornal-navigator' positronic/ source/opencode/` agora
retorna zero ocorrências (a grafia PT "jornal" como substantivo
permanece, sem confundir com o alias de comando).

`bun test packages/tui/test/feature-plugins/positronic/journal-route.test.tsx`
(2/2 pass, 11 expect calls) e `bun run typecheck` em `packages/tui`
(zero errors) confirmam as mudanças.

Sem nova ADR alocada; próximo ID livre permanece `0029`.

### 8.2 Dossiês de Execução dos 21 Épicos

#### Execução de J-1 — Transporte e Autorização

**Entrada:** schemas/ownership aprovados em G0; service/storage preparado em E1. Pontos de integração: grupos/handlers HTTP atuais, CLI journal e tools na camada `opencode`.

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

1. Registrar revisão/commit da spec usado nos testes de conformidade para evitar mudança silenciosa do alvo normativo; referências locais não substituem esse contrato.
2. Escolher ownership de `journal-state`, formato de ACL/identidade e transação de recovery; atribuir autoridade de migração por tabela.
3. Desenhar permissions com negações obrigatórias de conteúdo humano, independentemente do default permissivo da aplicação.
4. Alocar IDs de ADR livres somente na criação; atualizar ADR 0008 com os pontos efetivamente superados.
5. Resolver J-P4 antes da publicação do bridge; registrar partes iniciais de J-P1/J-P2 antes de G1 e J-P3/J-P5 antes de ativar os comportamentos correspondentes, conforme seção 7.

**Saída/aceite:** nenhuma fase depende de um contrato escondido no código ou de ADR numericamente inexistente. Documentação gerada continua posterior à implementação.

#### Execução de J-5 — Integração de Ponta a Ponta

**Entrada:** transporte final, storage novo e bridge em fixture.

1. Inicializar servidor autenticado e capturar porta/URL reais; abrir sessão de agente com grants mínimos.
2. Criar nota via tool; conferir resposta, arquivo, revisão no índice e suporte no Memory.
3. Ler pela CLI/HTTP e pelo preview TUI existente via adapter em G2; conferir schema composto legado e limite de resposta. Repetir leitura completa pela nova TUI em G5, sem permitir body write humano.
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
3. Gerar observação de conteúdo bounded e suportes de links explícitos. Documento maior que suporte do grafo recebe representação bounded sinalizada; leitura exata continua no journal, conforme grants. Não incluir fontes privadas na prosa de um suporte mais amplo; se não houver representação segura, conservar a restrição integral da nota.
4. Processar supersessão por revisão e retratar apenas evidências próprias; não remover support independente de um fato partilhado.
5. Integrar replay/rebuild para fontes journal registradas; rejeitar arquivo desconhecido ou revisão externa divergente até reconhecimento autorizado. Aplicar versão desejada por origem e barreira de leitura da seção 3.4, inclusive em cache/geração antiga.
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

1. Implementar handoff durável das conclusões de tentativas de `GlobalGraphOperations` com sequência estável; manter payload recuperável antes de resume ou retenção. O histórico público de 100 operações não é fila de entrega. Backlog cheio pausa admissão conforme política, sem descarte silencioso; coordenador Dream permanece independente e opt-in.
2. Claim de trabalho por `(completionId, destino)`, com completionId estável por operação/tentativa; versão da tarefa é metadata de processamento, não parte da unicidade da nota. Controlar backlog por batch e tempo, sem pular destino privado com base em um cursor global. Persistência repetida/recovery da mesma conclusão não emite novo completionId.
3. Projetar resultado por classe de acesso e destino autorizado, incluindo contadores; agregados globais não podem vazar por um snapshot parcial. Snapshot global sanitizado exige aprovação explícita; na ausência de destino/projeção autorizada, registrar item suspenso/skip fundamentado, sem publicar fallback global.
4. Converter com J-13 e append com requestId estável. Avançar checkpoint após commit canônico ou decisão terminal de skip registrada, não após simples retorno da skill.
5. Em crash após append, recuperar pelo requestId; em revogação, suspender item sem apagar o motivo nem reapresentá-lo a outro principal.
6. Agendar execução na infraestrutura Heartbeat existente e completar run apenas pelo dispatcher.

Troca de skill/policy version não gera um segundo snapshot da mesma conclusão/destino. Consultar commit anterior antes de recompor; mudança retroativa de formato é atualização explícita autorizada, não replay com novo ID. Resume cria nova tentativa rastreável da mesma operação; seu snapshot não afirma que o resultado parcial anterior nunca existiu.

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

**Entrada:** conclusão persistida de `Operation` global e projeção autorizada criada por J-10; schema público `OperationStatus` usado como referência, sem conceder automaticamente ao runtime acesso à API operator-only de histórico.

1. DTO de snapshot separa operationID/completionId, tentativa, destino, contadores autorizados, fontes visíveis e diagnósticos sanitizados. Campos de tentativa são propostos pelo handoff, não existentes no DTO público atual.
2. Validar estados/data/conclusão, action/result/resumable e resumo determinístico; não usar contadores/ledgers do `Run` legado. `processed` mede fontes processadas, não fatos publicados nem writes.
3. Produzir note draft bounded com type/tags/generated/occurred_at apropriados e requestId derivado de conclusão/destino.
4. Não incluir prompt integral, transcript nem detalhes de uma sessão que o destino não pode ler.
5. Comparar snapshots de success/partial/failed, interrupção parcial, resume e zero fontes; snapshot não retorna ao extractor Dream como novo episódio de execução. Repetir conclusão gera a mesma nota; concluir nova tentativa gera evento distinto autorizado.

**Saída/aceite:** função pura, replay estável, campos reais e nenhuma projeção pública acidental.

#### Execução de J-14 — Estado de Manutenção

**Entrada:** schema mínimo acordado na fundação e política de revisão/uso definida.

1. Implementar defaults lógicos sem gravação e validador de datas/estados/review.
2. Separar revisão do documento, revisão material para Memory e revisão operacional de uso/importância. A mudança de um contador não reescreve o arquivo.
3. Criar IDs de revisão a partir de fonte/rule version; reflag atualiza diagnóstico sem multiplicar entradas pendentes.
4. Persistir evento de transição com estado anterior/posterior e ator; repair de cold sem data exige operação explícita.
5. Definir limite para review e auditoria: compactação do histórico preserva resumo e estados necessários; saturação retorna diagnóstico, não descarte silencioso.

**Saída/aceite:** reads não mudam TTL, regra repetida deduplica e a mesma política/clock produz o mesmo resultado.

**Registro de execução (2026-10-14):** `@positronic/journal/src/maintenance.ts`
define contratos puros para review, transições de lifecycle, estado operacional e
log bounded de eventos. `Okf` valida extensões e datas reais sem inserir valores
em parse/serialize; `cold` incompleto é diagnóstico explícito. O estado JSON v1
aceita os novos blocos como campos opcionais compatíveis, sem materializar
defaults durante leitura. Review com conflito, stale, duplicate, unsupported ou
superseded bloqueia recall padrão; low-confidence e incomplete permanecem
revisáveis sem esse veto. O baseline de importance/decay ainda precisa ser
calibrado em J-P5, e J-15 conectará esses contratos às mutações autorizadas e à
persistência de eventos em transições reais. Nenhuma mutação foi habilitada aqui.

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
2. Integrar verificações no dispatcher existente, respeitando a cadência efetiva de J-16.1a: tarefa não devida não adiciona chamada LLM. Não prometer eliminar a execução LLM do próprio prompt Heartbeat original. Atraso/busy mantém tarefa devida; não avançar checkpoint por ausência de oportunidade.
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
| Mutation result | operationId, noteId quando aplicável, committed, documentRevision quando aplicável, operationalRevision, syncStatus, projectionStatus | Resultado estável de commit; plano/reinforce/purge têm estados próprios, sem revisão de documento fictícia nem promessa de conclusão de todas as projeções |
| Registro de origem/ACL | bundleId/noteId, origin fixa, restrições, autorização/revisão, revisão aceita/proteção e versão desejada da projeção, responsável pelo reconhecimento | Estado server-owned durável; ausência implica unresolved; divergência externa não promove nova revisão aceita |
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
3. Adquirir lock/claim com fencing; repetir consulta/reserva única de requestId dentro da região protegida e só então ler documento/ACL/revision atuais. Mesmo request concorrente observa uma única intenção/resultado; payload diferente conflita. Revalidar expectedRevision e protection. O lookup externo do passo 2 é apenas atalho, não exclusão de concorrência.
4. Reservar capacidade total e gravar intenção durável com dados/temporários suficientes para recovery. Antes desse ponto, falha não produz nota committed.
5. Para mutação de documento, escrever/sync temporário, publicar por rename e sync de diretório, conforme suporte do filesystem. Commit canônico é documentado nesse ponto; perda posterior de resposta não desfaz o arquivo. Archive/restore têm commit pelo rename de origem para destino com conteúdo/revisão verificados. Reforço somente operacional commita no storage durável correspondente, sem rename fictício de nota. Purge commita tombstone durável autorizado antes de unlink; remoção física tem progresso próprio e bytes só são descontados após verificação. Falha posterior não ressuscita a nota.
6. Atualizar progresso da intenção e índice derivado; gerar index/log de forma recuperável, sem afirmar atomicidade entre arquivo e bancos.
7. Liberar lock local de escrita; processar/propor replay Memory sem manter lock durante I/O remoto/LLM. Sync status fica pending até projeção válida.
8. Retornar resultado canônico. Se timeout do transporte impedir entrega, consulta autorizada por operationId/requestId permite descobrir se houve commit. Operação composta longa pode responder `202` com operationId e progresso; `committed` de um passo não significa compactação ou purge físico concluídos. Erro após commit não pode apagar essa informação.

Append requer ifAbsent/identidade reservada; mutações de documento requerem expectedRevision. Reforço compara a revisão material/operacional pertinente, sem incrementar revisão de conteúdo por simples uso. Consulta de operação passa pelas mesmas regras de acesso atuais e não retorna payload antigo após revogação.

Para archive/restore, o plano descreve origem/destino, mapping lógico e revisão esperada. Recovery reconhece qual arquivo existe e verifica conteúdo; coexistência inesperada ou hash divergente entra em conflito diagnóstico, não sobrescrita.

| Falha simulada | Recuperação obrigatória |
|---|---|
| Antes da intenção | Nenhuma nota nova; retry normal com mesmo requestId |
| Após intenção, antes do rename | Validar staging/revision e concluir ou abortar com auditoria; sem projeção Memory prematura |
| Após rename, antes de progresso/índice | Detectar afterRevision no arquivo, marcar committed e reconstruir projeções |
| Após índice, antes de Memory | Read local válido, sync pending e replay idempotente |
| Após Memory, antes de ack | Replay confirma mesma identidade/revision e entrega resultado original |
| Replay antigo após update/archive, ou worker vencido após novo owner | CAS/fencing na projeção rejeita a versão antiga; barreira de leitura omite suporte obsoleto, inclusive em gerações/cache anteriores |
| Duas requisições simultâneas com mesmo requestId | Reserva única dentro da região protegida; uma intenção/commit e mesmo resultado, ou conflict se payload divergir |
| Após tombstone de purge, antes de unlink | Nota permanece indisponível; remover somente o arquivo/revisão previstos e medir bytes após remoção |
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
- [ ] **Autorização:** ator/verificador forjado, operator-content-write negado, agent autorizado, grants por origem/proveniência, índice filtrado, alteração externa de proteção e revogação em cursores/outbox.
- [ ] **Storage:** UTF-8, tamanhos, campos desconhecidos, backup fora do bundle, colisão e multiprocess lock; arquivos inválidos diagnosticados sem descarte.
- [ ] **Recovery:** crashes antes/depois de intenção/rename/índice/commit Memory; requestId simultâneo, replay fora de ordem, fencing de worker antigo, reforço operacional e tombstone antes de unlink; resposta committed/pending.
- [ ] **Memory:** Graphify e SQLite, identidade estável, edges suportadas, retratação seletiva, restauração, rebuild sem ressurreição.
- [ ] **Writers:** conclusões de `Operation` global, parcial/interrupção/resume, multifonte e contadores parciais indisponíveis; mais de 100 conclusões entre ticks, handoff/restart, checkpoint por tarefa, cadência Heartbeat maior que tarefa e ausência de loops de auto-reforço.
- [ ] **Gestão:** revisão deduplicada, reforço útil, decaimento separado de confiança, síntese sem perder fontes/contradições, quota/retention/leases.
- [ ] **Migração:** amostra manual uma vez por entrada, contagens/backup/reconciliação sem duplicação e legado bloqueado claramente.
- [ ] **Contexto:** Global Agent/recall sem paths `JOURNAL.md` obsoletos, budgets preservados, cold/archive/deprecated fora do contexto padrão.
- [x] **TUI:** slash único/alias, lista e filtro completos, resize, interação durante busy, ausência de edição e ações confirmadas com revisão atual.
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
| v6 | TUI `/journal-navigator` sem edição humana |
| **v7 — 2026-10-14** | Revisão do plano contra código/spec; consolidação dos 21 épicos, sem mudança automática de aprovação |
| **v8 — 2026-10-14** | Detalhamento de execução dos 21 épicos, gates, DTOs/ownership, recovery, compactação, reforço, paginação e evidências; nova revisão interna sem ativar features |
| **v9 — 2026-10-14** | Revisão contra o Dream global ativo: Operation/OperationStatus, conclusões por tentativa e resume; correção de gates, cadências, autorização, concorrência de requestId, replay ordenado e commits de operações sem escrita de documento |
| **v10 — 2026-10-14** | Execução autorizada de G0/E1 e J-1 em ambiente privado: ADR 0023, fundação OKF/ACL/CAS/recovery, transportes autenticados, tools V1/V2 e evidências de verificação. G2 e corte de produção pendentes |
| **v11 — 2026-10-14** | J-2: `/journal-read`, solicitação agêntica `/journal-add`, argumentos validados como dados, CLI com composição compartilhada e precedência TUI/palette/shim verificada. Navigator J-18 e G2 pendentes |
| **v13 — 2026-10-14** | J-6 privado: store/API/CLI legadas removidas, conformidade recursiva, projeção v2 reconstruível e provider autorizado Global Agent V1/V2. G2, bridge e conversão piloto pendentes |
| **v12 — 2026-10-14** | J-3/J-4: harness de serviço e contratos gerados/ADRs alinhados. J-5 privado: tools reais, HTTP/CLI, fingerprints, restart/paginação/revogação e preview terminal; aceite Memory/contexto/piloto e G2 pendentes |
| **v14 — 2026-10-14** | Início parcial de J-10: handoff durável e ordenado por tentativa para conclusões de operações globais. Dispatcher, projeções autorizadas, checkpoints J-16 e append J-13 continuam pendentes |
| **v15 — 2026-10-14** | Conclusão de J-10: dispatcher (`dream-dispatcher.ts`), capability server (`dream-journal.ts`), CLI `positronic heartbeat journalize-dream {status,enable,pause}`, skill global `journaling-dream-worker`, integração com o prompt Heartbeat (`global-adapter.ts`) e snapshot determinístico (`dream-snapshot.ts`). Idempotência via `requestKey(completionID, destination)`, ACL de projeção por destino, gate `POSITRONIC_JOURNAL_OKF=1`, ADR 0025 registrada. Cobertura em `test/journal-dream.test.ts` (105 conclusões entre ticks + ACL privada) e `test/cli/positronic-dream-journal.test.ts` (consent/backfill/CLI). Bridge J-16 e produção permanecem fora |
| **v16 — 2026-10-14** | Plano detalhado da etapa II publicado em [`POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md`](./POSITRONIC_JOURNAL_STAGE_II_DETAILED_PLAN.md). Sequência A→H cobre J-7.1/2/4/6/7, J-7.3, J-8.1, J-8.3/4 e o aceite J-5.5 em fixture, **sem autorização para execução automática**. Gate G2 preservado (apenas diretórios temporários, sem HOME real). Push único após H.5 |
| **v17 — 2026-10-14** | J-14 schema privado: validação OKF das extensões/lifecycle/reviews, IDs e transições puras, defaults e eventos operacionais bounded compatíveis com state v1. Regras J-P5 permanecem provisórias; mutações autorizadas e persistência em runtime entram em J-15 |
| **v22 — 2026-10-14** | Execução de J-14 no código: schemas e helpers puros para lifecycle/review/operational state, compatibilidade aditiva do state v1, limites e compactação de eventos; typecheck do pacote passou; testes não executados nesta rodada |
| **v23 — 2026-10-14** | J-15 parcial: mutações CAS para proteção/lifecycle/review/reforço, restore por rename recuperável, grants e tools agent-only para flag/reinforce, endpoints HTTP/CLI de operações implementadas, storage stats e aging diagnóstico; purge documentado e mantido desativado. Typecheck de `@positronic/journal`/`packages/opencode` e testes focados de service/HTTP passaram. Compactação, repoMaintenance físico, outbox/retry archive-restore e testes adversariais restantes continuam pendentes |
| **v24 — 2026-10-14** | ADR 0026 registra decisões J-P2/J-P5 e compactação: purge desativado até política operacional; reinforce não altera importance; compactação reversível considera idade >6 meses e conexões do grafo, com graus positivos ainda sem limiar automático |
| **v25 — 2026-10-15** | J-15 ampliada: repoMaintenance não destrutivo, deduplicação de reinforcement, compactação agent-only por revisões e grau zero, arquivo/restauração com outbox durável e recuperação de retract; typechecks passaram, validação adversarial/semântica ainda pendente |
| **v26 — 2026-10-15** | J-16 privado: orquestração diária/semanal no Heartbeat existente, settings CAS, planos/checkpoints por fonte, budgets e delegações limitadas; skills globais e `/memory-care`; inventário administrativo e admissão Journal/outbox/backups/índices coordenada. ADR 0027, testes de retomada/ACL/quota e smoke real isolado. Compactação semanal permanece pending-agent, Memory observada separadamente e retenção física conservadora; produção e demais gates não foram ativados |
| **v27 — 2026-10-15** | J-17: ADR 0028 e contrato operacional consolidam fonte Journal/outbox, edição agêntica, pause/revogação, estados e CLI/settings reais. ADR 0022 alinhada a Origin.file, reforço/temperatura e retenção; ADRs históricas e índices atualizados. Revisão documental sem ativação, nova execução de piloto ou liberação dos gates de produção/retenção |
| **v28 — 2026-10-15** | Blocos 1–5: J-5.5 (5/5 journal-bridge-g2 — bridge replay/indisponibilidade/provider Global Agent com budget e preview integrado), J-7.3 (5/5 restore-recovery), J-7.6 (4/4 bridge-adversarial), J-8.1 pause gate (5/5 service), J-8.3/.4 (4/4 reconciliation-apply + `Reconciliation.apply` journal-injectable), endpoint G.5 `/positronic/journal/:key/reconcile` operator-only, J-15.2 (7/7 protection-bypass), J-15.7 (8/8 reinforce-semantic, com fix de `setProtected.confirmation`). Cobertura do escopo J-1..J-17 fechada em fixtures; revisão humana do inventário real, autorização de execução em HOME real e J-15.6/`J-18+` seguem fora |

| **v29 — 2026-10-15** | J-18 entregue: `/journal-navigator` e alias `/journal`, módulo TUI com API/schema de notas, filtros/busca server-side, paginação/cache bounded, seleção por identidade, cancelamento e retorno, layout responsivo e estados de falha/sync explícitos. Testes OpenTUI e typecheck do pacote; detalhes e falha preexistente de Schedules no relatório J-18. J-19..J-21/G5 e gates de HOME real permanecem pendentes |
| **v30 — 2026-10-15** | J-19–J-21/G5 em HOME isolado: ações autorizadas com CAS e confirmação, status consultável sem repetir intenção, auditoria paginada, saúde bounded e prioridade/uso/confirmação separados, docs/keymap e 25 snapshots; renderer integrado a HTTP autenticado por tokens de fixture. Falha preexistente de Schedules documentada; gates operacionais de HOME real/retenção/purge permanecem pendentes. [Relatório](../reports/POSITRONIC_JOURNAL_J19_J21_EXECUTION_2026-10-15.md) |
| **v31 — 2026-10-16** | Implementação autorizada localmente do menu de categorias `m` com planejador puro, confirmação MOVE, direitos por passo, Restore-first e relida/reconfirmação. Typecheck Journal/TUI e testes focados/integral do pacote Journal registrados no plano de execução da feature. Aceite manual em fixture, regressão TUI completa e gates operacionais permanecem pendentes; nenhum HOME real, commit ou push. |
| **v32 — 2026-10-17** | R13 atualizado contra o relatório da importação real: R13.3 documenta importação e revisão de integridade das 117 entradas; G2 completo continua aberto porque o relatório registra remoção das fontes sem backup e Memory pendente. ADR 0030 proposta para decisão humana de purge/retenção; sem alteração de runtime ou HOME. |
| **v33 — 2026-10-17** | Relatório R13 registra o limite de rollback do HOME já convertido e mantém G2 aberto. ADR 0030 aceita para R13.2/R13.4; nenhuma ação operacional no HOME nesta revisão. |
| **v34 — 2026-10-17** | Operador ratificou R13.2/R13.4 e autorizou somente preflight read-only de R13.1. ADRs 0026–0028 e índices atualizados; replay, pausa e escrita seguem fora da autorização. |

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

Achados adicionais corrigidos na revisão v9 (prevalecem sobre descrições históricas acima):

- O Dream global ativo não usa `Run`/ledgers legados: estados, contadores, IDs e snapshots foram alinhados a `Operation`/`OperationStatus`. `cancelled` não existe nesse contrato, e `processed` não mede fatos publicados.
- O limite de 100 na API de histórico limita a resposta, sem cursor de continuação; não é retenção física das operações globais. Polling desse histórico perde conclusões; resume regrava o mesmo registro. Handoff e identidade por conclusão/tentativa passam a ser requisitos antes do writer.
- Snapshot global sem projeção segura não é fallback autorizado. Contadores agregados também exigem grants; dados parciais ausentes não viram zeros ou contadores inventados.
- `nextDueAt` não torna a tarefa mais frequente que o Heartbeat que a despacha; alterar a cadência global permanece ação explícita. Quota conjunta exige coordenação dos writers Memory, além de medição.
- J-P1/J-P2 têm partes necessárias antes do primeiro append; purge pode ser decidido depois. Etapas E0–E6 não redefinem o roadmap F0–F5; TUI completa não bloqueia circularmente G2.
- Documento/índice bruto pode revelar proveniência negada. Leituras exatas, projeções, verificação de autoria e reconhecimento de alteração externa receberam regras explícitas, sem confiar em YAML como autorização.
- Lookup de requestId antes do lock não impede duas intenções concorrentes. Reserva única é revalidada sob exclusão; replay antigo não pode sobrescrever revisão nova nem expor contribuição suprimida enquanto Memory está pending.
- Reforço operacional e purge não têm o mesmo ponto de commit que rename de documento. Tombstone precede remoção física; operação composta informa progresso sem apresentar commit parcial como conclusão total.
- Adapter legado tem janela/limite explícitos; compactação separa grants de escrita agêntica e arquivo delegado; Global Agent recebe provider autorizado sem importar o runtime para seu pacote.

As revisões v7–v9 especificaram trabalho futuro onde não havia primitiva pronta, sem alterar runtime ou migrar dados. A execução autorizada posterior está registrada na v10 e na seção 8.1.1.

## Correção de projeções — issue 0013 (2026-10-16)

O [plano de recuperação Journal Memory](./POSITRONIC_JOURNAL_MEMORY_PROJECTION_RECOVERY_PLAN.md)
corrige a ponte já implementada: claim imediato por intenção, recuperação com
permissões herdadas atuais do agente, diagnósticos aditivos, composição por revisão
nas respostas e atualização autorizada do Navigator sem F5. Página/índice agregam
apenas a página retornada; saúde agrega o conjunto autorizado. Ausência de geração,
intenção inexistente e falha terminal deixam de aparentar fila ativa indistinta.
A revisão da ADR 0024 formaliza essa semântica sem migração física ou ativação dos
gates de produção. Resultados e limites pertencem ao plano de correção.
