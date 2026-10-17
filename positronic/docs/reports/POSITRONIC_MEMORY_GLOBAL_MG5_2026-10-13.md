# Memoria global — Navigator TUI MG5 (2026-10-13)

MG5 do [plano global](../plans/closed/POSITRONIC_CAPABILITY_MEMORY_GLOBAL_REFACTOR_PLAN.md)
implementada. O gate foi exercitado com renderizacao OpenTUI, transporte SDK
remoto autenticado, servidor HTTP real e fixtures isoladas Graphify/SQLite.
O corte do runtime e a matriz de fontes/recovery nos dois backends seguem na MG6.
Docker com volume persistente foi adiado para depois da primeira versao estavel.

## Entrega

Caminhos de codigo relativos a `source/opencode/`:

| Area | Mudanca |
| --- | --- |
| `packages/tui/src/feature-plugins/positronic/memory/workspace.tsx` | Workspace global com filtro, busca, paginas limitadas, Graph/List e detalhe das contribuicoes autorizadas. Separa cobertura de fontes, total autorizado, total filtrado, pagina visivel e componentes do subgrafo. |
| `.../memory/projects.tsx` | Picker com All projects, Without project e chaves autorizadas pelo servidor. Nao consulta o registry, nao abre projeto e nao muda diretorio do cliente. |
| `.../memory/{api,types,requests}.ts` | Tipo de no global do SDK com contribuicoes/evidencias; cursor/view enviados ao Explorer; compartilhamento de reads pendentes; erros preservam status/code/reason inclusive com payload vazio ou malformado. |
| `.../memory/layout.ts` | Grafo global permite componentes com origens diferentes; retiradas comparacoes de contexto local. |
| `packages/opencode/src/{dream.ts,positronic/memory/navigator.ts}` | Status inclui `viewFilters` calculado pela intersecao de grants read/provenance. `sourceSelection` aparece somente para operador autorizado e nao revela chaves negadas. Permite revisar inclusoes globais sem usar o filtro de leitura como alvo. |
| `packages/sdk/js/src/v2/gen/types.gen.ts` | Regenerado pelo script oficial para os campos adicionais do status. |
| `packages/positronic-global-agent/src/tokens.ts` | Aquisicao/liberacao do lock de tokens usa `Effect.acquireUseRelease`, protegendo o registro da finalizacao contra cancelamento HTTP durante a aquisicao. |
| `packages/tui/test/fixture/memory-remote-smoke.tsx` e suites existentes | Regressões de teclado, busca, paginas, snapshots confirmados, concorrencia, cancelamento, proveniencia, erros e cliente remoto real. |

### Navegacao

- Inicio: All projects, independente de projeto ativo ou registry vazio.
- `p`: filtro de origens autorizadas; Sem projeto e uma origem, nao outro banco.
- `/`: busca no servidor, debounce de 250 ms e limite de 1000 caracteres.
  Enter/Esc sai da edicao conservando a busca; input vazio limpa a busca.
- `]`/`[`: proxima/anterior pagina, com limites de 15 nos e 20 arestas.
  `v` alterna Graph/List. Cursor permanece vinculado ao filtro e revisao;
  conflito informa que a pagina mudou e pede refresh a partir da primeira.
- `j/k`, setas e Tab preservam navegacao/foco; selecao acompanha scroll.
  O modo compacto privilegia lista e selecao, com progresso global legivel.
- Detalhe mostra somente contribuicoes projetadas pelo servidor: origem,
  projeto/sessao/mensagem, revisoes, data, validade, extrator e metadata.
  Sem grant de proveniencia, informa indisponibilidade. Conteudo passa por
  sanitizacao e e rotulado como dado de referencia.
- `?` descreve os bindings atuais; Esc fecha dialog/edicao antes da rota.

### Mutacoes e lifecycle

`c/u/d/r` fixam acao, alvo global, revisao, selecao/fingerprint das fontes e
budget completo exibido. Antes do submit, revalidam revisao do grafo, settings,
fingerprint, budget e busy. Fonte/budget/settings alterados exigem nova revisao
pelo operador; nenhum alvo aprovado e trocado silenciosamente. Sem selecao de
fontes disponivel/autorizada, a TUI recusa iniciar a confirmacao.

Delete exige `DELETE GLOBAL MEMORY`; recreate exige `RECREATE GLOBAL MEMORY`
e informa preservacao dos suportes manuais. Mesmo com filtro de projeto ativo,
a mutacao continua global. Space escreve o toggle Dream global com CAS.
Bindings e comandos de acoes ficam protegidos durante dialogs/edicao de busca.

Refresh/status compartilham requests pendentes. Polling agenda a consulta
seguinte somente depois de concluir a anterior, com no maximo um poll pendente
por operationID. Trocar filtro cancela apenas a leitura da view; o monitor de
operacao permanece. Leituras canceladas/tardias nao substituem a selecao atual.
Fechar a rota interrompe requests/timers do cliente, sem cancelar a operacao
duravel do servidor. Falha de leitura remove a pagina anterior, evitando manter
conteudo potencialmente revogado na tela.

Estados distintos: grafo global ausente; publicado sem evidencias autorizadas;
filtro vazio; pagina/arestas limitadas; cobertura parcial ou indisponivel;
permissao/configuracao/backend/storage indisponivel ou incompatível. Contadores
indisponiveis nao viram zero. Arquivos sao explicitamente informados como fontes
nao implementadas; o Marco B permanece fora desta etapa.

## Validacao

Comandos executados nos diretorios indicados:

| Comando / cwd | Resultado |
| --- | --- |
| `bun ./packages/sdk/js/script/build.ts` no fork | exit 0; OpenAPI/SDK regenerados e build concluido. |
| `bun run generate` em `packages/client` | exit 0; sem diff. |
| Quatro suites `memory-{api,workspace,context,flows}.test.ts*` em `packages/tui`, via `bun test ... --only-failures` | 29 pass, 0 fail; 93 assertions; 4.05 s na execucao final. |
| `bun test test/server/httpapi-positronic-memory.test.ts --timeout 30000` em `packages/opencode` | 6 pass, 0 fail; 56 assertions; Graphify, 5.31 s apos correcao do lock. |
| Mesmo comando com `POSITRONIC_MEMORY_TEST_BACKEND=sqlite` | 6 pass, 0 fail; 56 assertions; 6.62 s na execucao final. |
| `bun test test/service.test.ts` em `packages/positronic-global-agent` | 13 pass, 0 fail; 78 assertions; 0.43 s, incluindo cancelamento durante aquisicao do lock e autenticacao posterior. |
| `bun test test/feature-plugins/positronic/ --only-failures` em `packages/tui` | 320 pass, 1 fail; 44 snapshots; 9.04 s. A falha e de Schedule, descrita abaixo. |
| `bun test --only-failures` em `packages/tui` | 534 pass, 1 skip, 1 fail; 52 snapshots; 12.43 s. Executado antes das tres ultimas regressões focadas; essas constam na execucao final de 29 testes. |
| `bun typecheck` em `packages/tui`, `packages/opencode` e `packages/sdk/js` | exit 0. |
| `./positronic/scripts/positronic-typecheck.sh` na raiz | 13 pacotes passaram; execucao final 4.65 s, 11 cache hits. |
| `git diff --check` na raiz e no fork | exit 0. |

### Smokes remotos

O sexto teste HTTP cria token de fixture e um cliente em outro processo,
executando a TUI real via `SDKProvider.request`, sem fetch simulado. Usa HOME e
registry temporarios do servidor, com diretorio do cliente sem capsula ativa.
Valida abertura global, origens autorizadas, filtro sem projeto, busca persistida,
Graph/List, refresh, ausencia de mutacoes ao navegar, cancelamento no fechamento
e frames de 140x48 e 80x24. Os testes de teclado/paginacao usam renderer OpenTUI;
nao houve sessao manual adicional em tmux nem conexao de maquina externa.

Artifacts locais preservados:

- Graphify: `/tmp/positronic-memory-mg5-graphify-qg101R/{wide,narrow}.txt`.
- SQLite: `/tmp/positronic-memory-mg5-sqlite-Z6u66u/{wide,narrow}.txt`.

As suites HTTP tambem verificam B negado ausente do picker e da projecao;
confirmacoes CLI/HTTP antigas continuam recusadas, e grafos experimentais locais
conservam bytes/modos/mtimes das fixtures.

### Falhas e correcoes durante a etapa

A repeticao do smoke autenticado revelou 401 depois de cancelar consultas.
O lock de tokens podia ser adquirido pelo trabalho assíncrono apos sua fiber
ter sido interrompida, antes de registrar `ensuring`, ficando preso. Aquisicao
e finalizacao agora sao atomicas em relacao a interrupcao, com teste dedicado.
O erro 401 tinha body JSON `null`; o decoder de erros tambem foi corrigido para
conservar o status em vez de lançar TypeError ao acessar `message`.

Testes intermediarios detectaram expectativas antigas de picker/empty state,
layout estreito sem espaco para a lista e waits de polling menores que o novo
intervalo serializado. O codigo e os testes foram corrigidos; nao foram
classificados como falhas preexistentes. Duas invocacoes acidentais de testes
na raiz falharam no preload JSX (`react/jsx-dev-runtime`); os comandos corretos
foram executados em `packages/tui`.

A unica falha da suite ampla e `schedule detail shows stale approval and the
reauthorization step`, em `schedule-workshop.test.tsx`: espera a frase
`positronic schedule authorize mail`, ausente no componente atual. Reproduzida
com os arquivos TUI extraidos por `git archive` do HEAD anterior
`d96cf1b04abbe4b08fe50bb6c23d99cc48ee8f5c`, em
`/tmp/positronic-mg5-baseline-oBPsaS/packages/tui`, sem mudancas MG5 nesse codigo.
O comando isolado foi `bun test test/feature-plugins/positronic/schedule-workshop.test.tsx -t 'schedule detail shows stale approval' --only-failures`
e retornou 1 fail. Nao declarar a suite ampla integralmente verde.

## Limites e continuidade

MG6 conserva a matriz dos dois backends, workflow skill, capabilities/guia,
recuperacao e corte do runtime. Docker com volume fica adiado ate a primeira
versao estavel do agente. O runtime do operador nao foi reiniciado;
nenhum storage real foi limpo/importado. Mutacoes e tokens usados na verificacao
pertencem a fixtures temporarias. MG5 nao implementa fontes de arquivo nem
importacao de grafos antigos.

Base da execucao: superproject `1d76fb108cbe10fc558431608e194522094d2bd5` e fork
`d96cf1b04abbe4b08fe50bb6c23d99cc48ee8f5c`. Implementacao publicada no
submodulo `source/opencode` pelo commit `b866c6712` (`main` ->
`fork-tracking-main`); o commit do superproject registra o gitlink e este
relatorio.
