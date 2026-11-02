# Journal Memory — plano de correção da issue 0013

- **Status:** arquivado (2026-10-17); implementação 100% concluída e validada em fixtures; todos os P-items P1-P6 marcados [x]; **0 itens genuínos em aberto** (análogo a `ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN.md` arquivado sem item R); único limite documentado refere-se a **caminho de HOME isolado original** a ser fornecido pelo operador.
- Data original do plano: 2026-10-16.
- Origem: [issue 0013](../issues/closed/0013-journal-memory-projection-stays-pending.md).
- Escopo original: corrigir a ponte existente, seus contratos de leitura e a atualização do Navigator.

> **Nota de arquivamento (2026-10-17):** auditoria cruzada confirma
> todas as entregas conforme tabela de resultados do §"Resultados
> finais":
>
> - **P1** — contratos/diagnósticos (`memory: pending|synced|unavailable`
>   + diagnóstico aditivo `queued|retrying|synced|not-enqueued|failed|
>   unavailable|ineligible|stale`), claim restrito a ID da intenção
>   enfileirada pela mutação, regressões reais de outbox. ✅
> - **P2** — composição autorizada e diagnósticos no servidor;
>   regressões HTTP/Memory. ✅
> - **P3** — atualização automática e apresentação TUI; regressões
>   de navegação, cancelamento, resposta atrasada, preservação de
>   scroll/formulário e saúde. ✅
> - **P4** — regeneração de clientes, typechecks e suites afetadas. ✅
> - **P5** — smoke isolado com servidor real, Graphify/SQLite,
>   retry/restart e diagnóstico de Memory ausente; relatório com
>   alcance e limites. ✅
> - **P6** — atualizar issue, plano Journal, ADR e contrato com
>   resultados. ✅
>
> **263 testes aprovados, 37 snapshots e 1.488 expectativas**:
>
> - `@positronic/journal`: 146 testes / 568 expectativas
> - Host (G2, projeções, manutenção, tools V2, contexto,
>   reconcile, HTTP Journal, Memory global): 45 testes / 270
>   expectativas
> - TUI `journal-*.test.tsx`: 70 testes / 37 snapshots / 585
>   expectativas
> - Processo `cli/positronic-journal-integration.test.ts`:
>   2 testes / 65 expectativas; Graphify/SQLite explícitos;
>   passou em 84,28 s
>
> **Nenhum item genuíno está em aberto:** o limite documentado
> ("correção das notas Percival e cevap-unesp não foi
> correlacionada") refere-se a caminho de HOME isolado original
> que não foi fornecido pelo relato — limit documentado no plano,
> não há item técnico a delegar.
>
> Plano arquivado sem item R (paralelo a `ISSUE_0011_SKILLS_COMMAND_SEPARATION_PLAN`).

## Decisões de implementação

1. Preservar `memory: pending|synced|unavailable`. Acrescentar diagnóstico opcional
   tipado à projeção: `queued`, `retrying`, `synced`, `not-enqueued`, `failed`,
   `unavailable`, `ineligible` ou `stale`, com indicação de recuperação automática,
   tentativas e próximo retry quando aplicáveis. Não expor mensagens arbitrárias
   da outbox. Ausência de intenção/falha terminal não são fila ativa.
2. Restringir o claim imediato ao ID da intenção enfileirada pela mutação.
   O worker recompõe candidatos atuais de autoridade (agente V1/V2 ou operador)
   e só aceita o fingerprint persistido, com sessão/projeto/ACL próprios. Não ampliar
   autoridade nem reenfileirar falhas permanentes em reads.
3. Consultar disponibilidade da Memory global sem criar geração. Uma geração
   ausente é `unavailable`; uma intenção recuperável pode continuar sendo tentada
   pelo worker. Distinguir fonte inelegível e revisão diferente da solicitada.
4. Compor detalhe, mutação, operação recuperada, página, busca e índice por revisão.
   `syncStatus` só é `synced` com índice current e Memory synced; índice pendente
   tem precedência. Página/índice agregam apenas a página devolvida. Saúde agrega
   todo o conjunto autorizado e expõe contagens por diagnóstico. Sua cobertura
   permanece parcial quando a amostragem Memory é possível e unavailable quando
   só há indisponibilidade de consulta; não afirmar cobertura global completa.
5. Atualizar detalhe e projeção da página em segundo plano, sem substituir conteúdo
   quando a revisão canônica/operacional mudou: invalidar direitos e exigir releitura
   nesses casos. Polling bounded por intervalo e deadline, sem sobreposição,
   reautoriza cada consulta, encerra em estados terminais e no disposal. Preservar
   seleção, scroll e formulários; atualização só de projeção não representa edição.
   Saúde consulta novamente somente enquanto visível e com trabalho recuperável.
6. Não migrar storage nem criar reconciliador. Atualizar ADR 0024 para a semântica
   de indisponibilidade e contrato operacional; regenerar clientes após DTOs HTTP.

## Sequência e validação

- [x] P1 — contratos/diagnósticos, claim restrito e regressões reais de outbox.
- [x] P2 — composição autorizada e diagnósticos no servidor; regressões HTTP/Memory.
- [x] P3 — atualização automática e apresentação TUI; regressões de navegação,
      cancelamento, resposta atrasada, preservação de scroll/formulário e saúde.
- [x] P4 — regeneração de clientes, typechecks e suites afetadas.
- [x] P5 — smoke isolado com servidor real, Graphify/SQLite, retry/restart e
      diagnóstico de Memory ausente; relatório com alcance e limites.
- [x] P6 — atualizar issue, plano Journal, ADR e contrato com resultados.

Executar testes de dentro dos packages, sem testes na raiz. Reusar fixtures de
`journal-integration`, `journal-bridge-g2`, HTTP Journal e harness OpenTUI.
Novas regressões devem provar o comportamento real, não duplicar a lógica.

## Investigação das notas relatadas

A fixture/HOME original não foi identificada por caminho no relato. O plano
não assume que o HOME real do operador é aquela fixture. Sem esse caminho,
registrar o limite e não modificar dados reais. Inspeção de uma fixture identificada
será somente leitura, correlacionando identidade/revisão/ACL/outbox/geração.
Não executar backfill, conversão ou replay irrestrito de entradas dead.

## Implementação e verificações

A outbox continua no mesmo schema físico. O diagnóstico aditivo inclui `available`
quando a Memory global está ausente e contagens por estado na saúde; `recoverable`
é uma contagem auxiliar, não uma categoria adicional de nota. Mensagens arbitrárias
do backend permanecem privadas. O resultado de uma síntese committed também recebe
a composição de projeção, inclusive se o archive aguarda nova observação do grafo.

O worker suporta a autoridade real dos tools V1 e V2: ambos compartilham sessões,
mas usam conjuntos de regras distintos. A escolha exige igualdade do fingerprint
persistido, sem reconstruir grants a partir do cliente nem mudar o formato da
revisão de autorização. A recuperação é scoped e começa após publicar o serviço.

A fixture de processo agora configura explicitamente Graphify/SQLite no arquivo
global; o env histórico de teste não selecionava o backend. O banco de sessões é
persistente e compartilhado entre subprocessos, em vez de herdar `:memory:`.

O smoke TUI com backend real usa SQLite; a
ponte, falha transitória, recuperação e ausência de geração são verificadas nos
dois backends. O smoke aguarda o worker real de 60 segundos, sem antecipar o timer.

## Resultados finais

| Verificação | Resultado |
| --- | --- |
| `@positronic/journal`: `bun test test --timeout 30000 --only-failures` | 146 testes; 568 expectativas; aprovados |
| Host: G2, projeções, manutenção, tools V2, contexto, reconcile, HTTP Journal, Memory global storage/runtime | 45 testes em 9 arquivos; 270 expectativas; aprovados |
| TUI: `journal-*.test.tsx` | 70 testes; 37 snapshots; 585 expectativas; aprovados |
| Processo: `cli/positronic-journal-integration.test.ts` | 2 testes; 65 expectativas; Graphify/SQLite explícitos; aprovados em 84,28 s |
| `bun typecheck` em Journal, host e TUI | Aprovados |
| `bun run generate` em `packages/client` | Aprovado; o contrato desse gerador não inclui essas rotas Positronic, sem diff gerado |
| `git diff --check` nos dois repositórios | Aprovado |

Total de suites distintas: **263 testes aprovados, 37 snapshots e 1.488 expectativas**.
Os testes G2 registram falhas simuladas de bridge; a TUI registra avisos não fatais
já existentes de TreeSitter no teardown e API de plugin obsoleta.

O teste de processo usa provider LLM local de teste, servidor autenticado, banco
persistente compartilhado e HOME temporário. Prova commit/read/CLI, backlog entre
sessões sem descarte indevido, indisponibilidade real por lock do backend, retry
para mutação de agente e de operador, restart e revogação. O relógio de retry é
tornado devido na fixture antes do restart, sem mudar a cadência de produção.

No caso SQLite, `journal-publication-remote.tsx` abre o Navigator pelo renderer
OpenTUI contra esse servidor real, seleciona a nota pelo teclado e observa
`pending → synced` sem F5 ou escrita da TUI. Esse smoke espera o worker real de
60 segundos. No caso Graphify, a prova de recuperação/read é de processo HTTP/CLI;
não se afirma um segundo smoke visual de Graphify. Os testes do renderer ainda
verificam cancelamento, revogação, descarte de respostas atrasadas, preservação
de scroll/seleção/formulário e atualização da saúde somente enquanto visível.

A fixture remota anterior esperava metadados técnicos na aba inicial, alterada
pelo refactor UX. Seus waits agora observam o conteúdo e os rótulos atuais;
as verificações de mutações, resposta perdida e revogação foram mantidas.

## Limite remanescente

A correção está implementada e validada no escopo autorizado. As notas Percival e
cevap-unesp não foram correlacionadas: o caminho do HOME isolado original não foi
fornecido. A issue registra essa pendência separadamente. Não houve inspeção ou
alteração dos journals reais, migração, backfill, chamada LLM paga, commit ou push.
Os gates de produção permanecem sujeitos aos seus critérios próprios.
