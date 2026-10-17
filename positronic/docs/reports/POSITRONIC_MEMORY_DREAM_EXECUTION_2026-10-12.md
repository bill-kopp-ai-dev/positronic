# Execução Memory + Dream — 2026-10-12

> Relatório histórico da implementação MD0–MD7 e do desenho anterior. A TUI,
> o storage local e os contratos operacionais foram atualizados depois por
> MN5–MN6; consulte o [relatório Memory Navigator](./POSITRONIC_MEMORY_NAVIGATOR_EXECUTION_2026-10-12.md)
> para comportamento e evidências atuais.

- **Estado:** implementação MD0–MD7 entregue; gates locais aprovados.
- **Plano:** [Memory + Dream](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_DREAM_PLAN.md).
- **Decisão:** [ADR 0021](../decisions/0021-memory-dream-runtime.md), complementar a 0013/14/15/16.
- **Operação:** [config, CLI, TUI e recuperação](../MEMORY_DREAM.md).
- **Ambiente:** Linux 7.2.5-3-omarchy; Bun 1.4.2 (744846f84); Effect 4.0.0-beta.83.
- **Base do superproject:** `2b91487791b38941417ec3d067d871997e461b40`.
- **Base do fork:** `d66e275031fb4c7ce621afed3c17ba533e9173f3`.
- **Entrega:** alterações no workspace; sem commit, push ou publicação.

Os testes/smokes usam estado temporário e dados sintéticos. Não usam transcripts
pessoais nem providers pagos. HTTP/LLM fixtures locais exigiram executar listeners
fora do sandbox que proíbe bind. Isso não alterou HOME/config do operador.

## Gates e efeitos observados

| Etapa | Entrega | Evidência |
|---|---|---|
| MD0 | Revisão opaca, busca literal, contratos contextuais, Dream v2 e recall opt-in | ADR 0021 aceita antes das mudanças; ADRs/índice complementados |
| MD1 | CAS dentro do lock/transação, homônimos isolados, busca/paging comuns, delete incidentes, lifecycle, backup v1 | Memory 19 testes; concorrência CLI/HTTP e restart nos dois backends |
| MD2 | Config global strict, provider compartilhado por V1/V2, diagnóstico bloqueante | Config/runtime, ferramentas V2, servidor/CLI e smokes SQLite/Graphify |
| MD3 | Reserva/runID antes do 202, worker scoped, ledgers/revisões, métricas, migração, Workshop idempotente, sugestões e supressões | Pipeline com falhas após commit/staging; driver de sessões reais com LLM fixture e disposição de instância |
| MD4 | HTTP tipado/autorizado, CLI contextual, tools canônicos, confirmação/CAS e audit | Matriz HTTP real com ambos os backends, tokens inválidos/revogados, policy deny e audit indisponível |
| MD5 | Recall bounded por turno, origem da sessão, sem baseline persistido | Provider turns V1 e V2; disabled/deny/timeout, ANSI/OSC/tag injection e isolamento |
| MD6-G0/G1/G2 | Layout puro, diagrama 15/20, keyboard/history/cursor, lista compacta, edição/preview/restore | 10 testes TUI, 2 snapshots; TUI real via HTTP em processo/HOME distintos, 120×40 → 80×24 |
| MD7 | SDK/client/capabilities regenerados, typechecks, docs de operação/F2 e evidências versionadas | Comandos abaixo, smokes e capturas anexas |

O driver real de Dream cria duas sessões, marca uma busy e verifica que somente
a idle é analisada. Após idle, existem duas observações, relações `mentions` e
uma proposta **staged** no Workshop. Repetir normal/force não duplica efeitos;
retomar uma sessão produz outra revisão. Uma análise bloqueada é interrompida
pela disposição da instância, com run cancelled e HOME lock removido. Policy deny
impede iniciar análise; ask exige caminho explícito de operador quando trust
não converte ask para allow.

O teste de recuperação falha exatamente após a escrita Memory e após staging do
Workshop, antes dos checkpoints correspondentes. Retry preserva a revisão já
escrita, reutiliza análise persistida e mantém o mesmo ID da proposta. Falha de
staging fica partial e não marca sinal falso como sucesso. Contadores refletem
evidências committed por revisão; métricas de uso incompleto são identificadas.

Sugestões de dois projetos conservam observação/ref/revisão de origem. Todos os
projetos precisam ser legíveis. O teste simula uma resposta perdida após commit
global, antes do estado accepted: retry preserva a revisão global, sem segunda
escrita; payload divergente gera 409. Nenhuma skill é autoaprovada.

A matriz HTTP verifica confirmação contextual de exclusão, edição humana de nó
Dream, supressão/restauração individual, seleção de projeto por deep link,
subgrafo bounded e cursor invalidado por alteração de vizinho. `auditFailed`
sinaliza commit sem audit; repetir criação com ifAbsent gera conflito e conserva
a revisão aplicada. Audit não contém conteúdo nem metadados arbitrários do nó.

## Testes e comandos reproduzíveis

Sempre usar o cwd do package indicado, nunca `bun test` na raiz do fork.

| cwd sob `source/opencode/packages` | Comando | Resultado |
|---|---|---|
| `positronic-memory-graphify` | `bun test test/service.test.ts test/durability.test.ts` | 19 pass, 76 assertions |
| `positronic-memory-explorer` | `bun test test/service.test.ts` | 2 pass, 8 assertions |
| `positronic-skill-workshop` | `bun run test` | 28 pass, 62 assertions |
| `positronic-journal` | `bun test test/markdown-store.test.ts` | 17 pass, 48 assertions |
| `core` | `bun test test/session-runner.test.ts test/system-context/registry.test.ts` | 96 pass, 284 assertions |
| `opencode` | comando focado abaixo | 35 pass, 195 assertions; Dream/recall/runtime/tools/system context |
| `opencode` | `bun test test/session/prompt.test.ts --test-name-pattern 'recall reaches'` | 1 pass, 3 assertions; 60 testes fora do filtro |
| `opencode` | `bun test test/server/httpapi-positronic-memory.test.ts test/server/httpapi-authorization.test.ts` | 21 pass, 124 assertions; Graphify + regressão de auth |
| `opencode` | `POSITRONIC_MEMORY_TEST_BACKEND=sqlite bun test test/server/httpapi-positronic-memory.test.ts` | 9 pass, 97 assertions; mesma matriz Memory/Dream com SQLite |
| `tui` | `bun test test/feature-plugins/positronic/memory-workspace.test.tsx test/feature-plugins/positronic/memory-flows.test.tsx` | 10 pass, 51 assertions, 2 snapshots |

Comando focado em `packages/opencode`:

```bash
bun test test/dream.test.ts test/dream-analysis.test.ts test/dream-pipeline.test.ts \
  test/dream-candidates.test.ts test/dream-runtime.test.ts test/memory-recall.test.ts \
  test/memory-runtime.test.ts test/memory-tools-v2.test.ts \
  test/session/system.test.ts test/system-context/positronic.test.ts
```

Total da matriz listada: **238 testes aprovados**, sem falhas na execução final.
Não equivale à suíte de todos os workspaces upstream; packages fora do escopo
não foram declarados validados.

Validações adicionais:

- `bun run typecheck` em core/opencode/tui/Memory/Explorer/Workshop.
- `./positronic/scripts/positronic-typecheck.sh` da raiz: 13 packages aprovados.
- `bun run docs:capabilities` e `bun run docs:capabilities:check` no fork.
- `bun run generate` em `packages/client` (sem diff adicional de protocolo core).
- `bun run script/build.ts` em `packages/sdk/js`, com HOME/XDG isolados em
  `/tmp/positronic-memory-sdk-20261012`; SDK gerado e compilado.
- `git diff --check` no superproject e no fork.

Fixtures antigas foram ajustadas ao contrato atual: timestamps Memory são do
servidor, não do caller; o teste Explorer avança a resolução de milissegundo para
verificar timeline. O stub de Projects no teste Journal passou para Layer.mock
porque a interface já havia crescido. Expectations do template Workshop foram
alinhadas aos nomes existentes de capabilities. Não houve mudança de runtime Journal.

## Smokes entre processos e capturas

Comandos da raiz:

```bash
bun tests/integration/memory-dream-smoke/run.ts
bun tests/integration/memory-dream-smoke/run.ts --sqlite
```

Driver e instruções: [smoke](../../../tests/integration/memory-dream-smoke/README.md).
CLI e HTTP disputam a mesma revisão: exatamente um writer vence. Após SIGTERM e
restart, conteúdo/revisão são iguais. IDs homônimos existem nas duas cápsulas.
A TUI, em outro processo com HOME vazio, lê o backend do servidor, recentraliza
um nó, redimensiona e abre Dream. A captura só ocorre após conteúdo do subgrafo
estar renderizado. Os processos são encerrados; polling e requests têm teardown.

| Backend | Ambiente temporário | Evidências versionadas |
|---|---|---|
| Graphify | `/tmp/positronic-memory-smoke-graphify-fr3nsY` | [JSON](memory-dream-2026-10-12/graphify-evidence.json), [120×40](memory-dream-2026-10-12/graphify-tui-120x40.txt), [80×24](memory-dream-2026-10-12/graphify-tui-80x24.txt) |
| SQLite | `/tmp/positronic-memory-smoke-sqlite-k9nlYN` | [JSON](memory-dream-2026-10-12/sqlite-evidence.json), [120×40](memory-dream-2026-10-12/sqlite-tui-120x40.txt), [80×24](memory-dream-2026-10-12/sqlite-tui-80x24.txt) |

## Limites e pendências explícitas

- **Cross-host:** ambiente separado não disponível. O smoke local prova processos
  e HOMEs distintos via HTTP; firewall/proxy/distribuição do cliente permanecem F3.
- **Provider real:** nenhum consumo pago. Análise e provider turns foram exercitados
  com fixtures locais; preços/tokens podem ser ausentes e ficam como accounting incompleto.
- **Escopo de sessão:** a elegibilidade exige directory da cápsula/instância atual;
  não agrega automaticamente instâncias abertas em subdiretórios. Não cruza cápsulas
  por projectID global upstream.
- **JSON:** leitura interna pode carregar o grafo completo; limites são de resposta,
  recall e layout, não um índice parcial sobre disco. SQLite mantém FTS, mas o
  contrato público lexical comum prevalece sobre sua sintaxe FTS.
- **Legado:** v1 sem revisão/evidência permanece legacy-unverified; counts não
  viram propostas. Force revisa elegibilidade e reaplica planos persistidos;
  não vence atividade, CAS, intervenção humana ou supressão.
- **Restauração:** remove uma supressão, permitindo próxima escrita elegível;
  não promete recriação imediata de uma revisão já committed.
- **Retenção:** history_limit limita runs terminalizados por projeto; ledgers e
  checkpoints permanecem para recuperar e deduplicar. Compactação/portabilidade
  continuam F3, sem limpeza destrutiva neste fechamento.
- **Locks:** owner remoto, ausente ou não verificável exige investigação manual;
  só ESRCH no mesmo hostname permite recuperação automática. O Flock antigo com
  recuperação por idade não atende este contrato; o helper comum usa evidência de owner.
- **Atividade:** falha ao persistir marcador impede iniciar uma sessão que pudesse
  ser consolidada como idle indevidamente. Falha de recall, por sua vez, omite o
  bloco e mantém a conversa.
- **Audit:** não há transação única entre storage e arquivo audit. Commit parcial é
  explícito; CAS/idempotency evita duplicação, mas não garante reparar audit perdido.

Recall/Dream podem ser desligados separadamente. Backend/path não mudam por
request e não há migração automática para outro backend. Backups v1 são mantidos;
rollback via checkout antigo não é garantido. Essas limitações estão também no
[guia operacional](../MEMORY_DREAM.md).
