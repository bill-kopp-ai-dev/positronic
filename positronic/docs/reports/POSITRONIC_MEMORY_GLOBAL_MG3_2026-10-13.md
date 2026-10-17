# Memoria global — implementacao MG3 (2026-10-13)

MG3 do [plano de refatoracao global](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_GLOBAL_REFACTOR_PLAN.md)
implementada no runtime do fork. A conexao das superfícies externas segue na
MG4/MG5; os smokes e a matriz de recuperacao permanecem pendentes.

## Alteracoes

Arquivos relativos a `source/opencode/`:

| Arquivo | Mudanca |
| --- | --- |
| `packages/opencode/src/session/session.ts` | `Session.listGlobal` aceita offset para percorrer paginas sem depender do projeto ativo. |
| `packages/opencode/src/positronic/memory/candidates.ts` | Inventario global percorre paginas limitadas, resolve origens verificadas, checa autorizacao antes de ler transcripts, preserva filtros de idade/atividade e distribui o limite em rodizio entre projetos com cursor. Origem historica irresolvida e contada, nunca atribuida ao projeto ativo. |
| `packages/opencode/src/positronic/memory/global-dream.ts` | Converte analises em Evidence/Support no adapter global. Cada suporte e independente; identidade de entidade inclui a origem da sessao para nao fundir rotulos lexicais ambiguos. Revisoes anteriores da mesma origem sao retratadas por CAS antes da nova evidência; checkpoints, cursor e sinais ficam dentro da geracao. |
| `packages/positronic-memory-graphify/src/global-adapter.ts` | Leitura de evidencia por ID/origem com grant de escrita, necessaria para commits idempotentes e retracao da evidencia anterior. |
| `packages/opencode/src/positronic/memory/global-graph-operations.ts` | Operacoes globais duraveis com inventario fixado, staging em nova geracao, budgets, CAS de publicacao, idempotencia, resume, recuperacao de publicacao interrompida, exclusao por manifest e acknowledgements globais exatos para delete/recreate. |
| `packages/opencode/src/positronic/memory/global-storage.ts` | Delete global atomico por CAS e auditoria sem conteudo. Geracoes antigas continuam retidas. |
| `packages/opencode/src/dream.ts` | Um worker Dream por escopo do servidor/HOME usa reserva global, lista sessao V1/V2 sem depender do cwd e aplica Policy por origem antes da leitura do transcript. Friccoes repetidas entre fontes autorizadas geram proposta global idempotente no Skill Workshop. |
| `packages/opencode/src/positronic/memory/dream-pipeline.ts` | Candidate admite identidade de origem verificada, sem exigir alteracao imediata dos consumidores historicos. |

## Protocolo e limites

- A selecao usa `GlobalSettings.sources`; o request nao escolhe projetos nem
  cria grants. Origem de projeto e resolvida pelo capsule mais proximo validado;
  sessao global so e reconhecida quando seu diretorio canonico e o HOME do
  servidor. Outras origens ficam `unresolved` e nao entram na coleta automatica.
- Cada fonte e autorizada para `dream_run` e `memory_upsert` antes de ler seu
  transcript e e revalidada antes do commit. O suporte de sessao de projeto tem
  visibilidade `project`; sessao global exige grant global. Transcript nao e
  persistido em inventario, operacao, evidencia ou Workshop.
- O executor limita o inventario a 10.000 sessoes e usa os limites globais de
  10 lotes, 200 analises e 30 minutos. Candidato elegivel e limitado a 20 por
  lote. A coleta intercala projetos; o cursor aponta para a ultima fonte
  consolidada.
- Update copia a geracao publicada e altera somente evidencias Dream da propria
  origem. Suportes humanos e de outras origens ficam intactos. Create vazio
  publica grafo vazio; recreate exige acknowledgement global e monta uma nova
  geracao das fontes elegiveis. Delete muda apenas o manifest. Geracoes antigas
  nao sao coletadas fisicamente.
- O worker e iniciado no escopo da aplicacao e a reserva em `coordinator.json`
  serializa HOME entre processos. Settings globais iniciam desligadas; a
  superficie que habilita/configura Dream sera ligada na MG4.
- A API antiga de status/operacoes continua recusada pelo runtime global durante
  a transicao. HTTP, CLI, tools, recall e Navigator pertencem a MG4/MG5.

## Validacao

- `bun run typecheck` em `source/opencode/packages/positronic-memory-graphify`: exit 0.
- `bun run typecheck` em `source/opencode/packages/opencode`: exit 0.
- Nenhum teste ou smoke foi executado nesta etapa. Portanto, o gate de aceite
  A/B/global, recuperacao de operacao e preservacao de suporte humano ainda nao
  esta declarado verde; deve ser coberto na matriz MG6.
- `git diff --check` no repositorio do fork: exit 0 antes do registro deste
  relatorio. Implementacao registrada no commit `29ea49334` do fork e publicada
  em `fork-tracking-main`; nenhum dado foi excluido.
