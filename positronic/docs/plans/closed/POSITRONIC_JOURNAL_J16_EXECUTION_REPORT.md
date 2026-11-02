# Journal J-16 — Cadências, Política e Disco

Data: 2026-10-15. Execução privada autorizada pelo operador; decisões na
[ADR 0027](../decisions/0027-journal-cadence-disk.md). Automação de produção
permanece opt-in, com o gate OKF e as políticas atuais.

## Implementação

| Requisito | Entrega |
|---|---|
| J-16.1/1a/2 | `TaskStore` compartilhado, settings CAS, claims por processo/revisão, checkpoints por fonte, tarefas diárias/semanais independentes e status com frequência efetiva. Execução exclusivamente no callback admitido do Heartbeat existente; nenhuma tarefa não devida chama LLM |
| J-16.3 | Delegação explícita por sessão e ação; runtime fixa nota/revisão e revalida claim, origem e policy. Escrita factual, proteção, restore e ações administrativas conservam seus papéis |
| J-16.4 | Worker determinístico: inventário autorizado da fonte → candidatos → plano durável → ações permitidas → reconciliação canônica → relatório. Retomada preserva plano e requestId; falha não avança checkpoint nem bloqueia outras tarefas/fontes |
| J-16.5 | Skills globais `memory-maintenance` e `memory-care`, espelhos no pacote e seed não destrutivo. `/memory-care` registrado como comando conversacional |
| J-16.6 | 90/180 dias configuráveis, compactação com mínimo adicional de mais de seis meses de calendário. Grau zero só com cobertura autorizada completa; desconhecido, protegido, revisão pendente e graus positivos são poupados |
| J-16.7 | Validação de inteiros/budgets/ordenação de intervalos e `warn < critical <= hard`. Tetos 16/64 MiB e reserva mínima 64 KiB preservados; overrides programáticos não elevam esses tetos |
| J-16.8 | Estatísticas administrativas com bytes de arquivos aparentes/alocados, livre, categorias, reservas e pressão; deduplicação de inodes e cobertura parcial explícita |
| J-16.9/9a | Admissão Journal/outbox/backup/export gerenciado sob lock por HOME; intenções, cópias temporárias e índices entram no orçamento. Memory e SQLite compartilhado são observados separadamente, sem hard limit conjunto |
| J-16.10/11 | Retenção física `retain-all-until-policy`; sem coleta de gerações/archives/backups/tombstones, VACUUM, gc/prune ou criação de `.git`. Rebuild de índice verifica espaço temporário; nenhuma promessa de ganho por arquivamento |
| J-16.12 | Clocks simulados, restart, claims concorrentes, fencing, limites, privacidade e retenção; smoke do dispatcher/sessão reais em HOME isolado com Heartbeat de seis horas |

Código principal:

- [maintenance-dispatcher.ts](../../../source/opencode/packages/opencode/src/positronic/journal/maintenance-dispatcher.ts): seleção, plano, budgets e retomada.
- [maintenance-runtime.ts](../../../source/opencode/packages/opencode/src/positronic/journal/maintenance-runtime.ts): composição de serviços, delegação e status/CLI administrativos.
- [task-store.ts](../../../source/opencode/packages/opencode/src/heartbeat/task-store.ts): claims, configuração e relatórios duráveis compartilhados.
- [disk.ts](../../../source/opencode/packages/positronic-journal/src/disk.ts): inventário, política, reservas e admissão.
- [access.ts](../../../source/opencode/packages/opencode/src/positronic/journal/access.ts): grants e barreira durável de supressão/retração para resfriamento.

A restauração da outbox foi corrigida: restore exige nova revisão já enfileirada;
rollback de mutação não publicada é um caminho interno separado, limitado à
revisão suprimida. A admissão de outbox reutiliza o lock Journal e mantém
consultáveis os intentos existentes ao atingir capacidade.

## Operação

```sh
positronic heartbeat memory-maintenance status
positronic heartbeat memory-maintenance disk
positronic heartbeat journalize-dream status
```

Para habilitar em um ambiente explicitamente aprovado, com OKF ativo e
Heartbeat já configurado:

```sh
positronic heartbeat memory-maintenance enable --session ses_SOURCE \
  --expected-revision 0 --every 1d --acknowledge 'MEMORY MAINTENANCE'
```

Sem `--delegate`, há inspeção/dry-run. `--delegate cool` e `--delegate archive`
são autorizações distintas da tarefa diária. A semanal usa
`--task memory-compaction --every 7d --delegate compact`. `enable`/`pause`
exigem a revisão de `status`; reconfiguração não aceita revisão antiga.

Compaction produz propostas `pending-agent`: a tarefa não afirma que uma
síntese factual foi executada. A execução continua exigindo agente autorizado,
revisão semântica e o protocolo reversível de J-15. Os relatórios registram o
estado das projeções; reconciliação canônica não afirma que Memory está synced.

## Verificação

| Diretório | Verificação | Resultado |
|---|---|---|
| `packages/positronic-journal` | `bun test --timeout 30000 --only-failures` | 101 testes passaram |
| `packages/opencode` | `test/journal-maintenance.test.ts`, `test/server/httpapi-positronic-journal.test.ts`, `test/command/journal.test.ts`, `test/cli/positronic-journal-maintenance.test.ts` | 23 testes, incluindo os dois smokes CLI/runtime |
| `packages/opencode` | `test/journal-dream.test.ts`, `test/cli/positronic-dream-journal.test.ts` | 14 testes passaram |
| `packages/positronic-memory-graphify` | `test/maintenance-connections.test.ts`, `test/global-memory.test.ts` | 20 testes passaram, Graphify e SQLite |
| `packages/positronic-skill-workshop` | `test/seed-templates.test.ts` | 12 testes passaram |
| raiz | `./positronic/scripts/positronic-typecheck.sh` | 13 pacotes |
| `packages/client` | `bun run generate` | Executado; nenhum diff gerado necessário para o contrato Client atual |
| raiz upstream | `bun scripts/generate-capabilities-docs.ts` | Contratos/ADRs gerados atualizados |
| raiz | Validador `skill-creator` nas duas skills e `git diff --check` nos dois repositórios | Passaram |

O smoke real usa HOME/XDG/DB temporários, API LLM fake e serviços/dispatcher de
produção. A fixture antecipa somente `next_run_at`, mantendo a definição real
de seis horas; não há espera de seis horas nem tick de produção acelerado.
Verifica consentimento, resfriamento uma vez, checkpoint persistido, tarefa não
devida pulada, definição preservada e barreira de recall retraída. O texto
privado da fonte não chega ao prompt do Heartbeat.

As demais verificações incluem quota com backup retido, reserva para temporários,
hardlinks, symlinks, administração global separada da leitura de projeto,
revogação de worker, limite de ações entre dispatches, fonte negada sem starvation,
propostas semanais sem escrita factual e preservação de gerações/leases/backups.

## Limites preservados

- Nenhuma automação foi habilitada no HOME real; nenhuma nota real foi migrada.
- Memory, Dream, gerações e SQLite compartilhado não recebem quota conjunta.
  Inventário de arquivos e espaço livre não cobre toda a VPS ou writes externos.
- Archive e rebuild podem manter ou aumentar bytes; não demonstram economia.
- Retenção final/purge, validação semântica das sínteses e os demais gates do
  plano continuam nos épicos correspondentes. Não há coleta física automática.
- Relatórios operacionais são bounded e substituídos por destino/configuração;
  essa regra não coleta histórico canônico nem resultados necessários a recovery.

Commits e publicação não foram executados nesta etapa.
